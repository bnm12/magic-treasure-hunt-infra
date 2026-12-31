import assert from "node:assert/strict";
import {
  buildWandWritePlan,
  decodeWandRecords,
} from "../../website/src/utils/wandLedgerCodec.ts";
import { encodeTag } from "../ndef.mjs";

const YEAR = 2026;
const bytes = (...values) => Uint8Array.from(values);
const url = { recordType: "url", data: bytes(4, ...Buffer.from("example.org/")) };
const meta = { recordType: "x-hunt:meta", data: bytes(7, 234, 3, ...Buffer.from("Ada")) };
const contact = (size) => ({
  recordType: "mime",
  mediaType: "text/vcard",
  data: new Uint8Array(size).fill(0x78),
});
const hunt = (year, ...spots) => {
  const mask = spots.reduce((sum, spot) => sum | (1n << BigInt(spot - 1)), 0n);
  const data = Buffer.alloc(8);
  data.writeBigUInt64BE(mask);
  return { recordType: `x-hunt:${year}`, data: new Uint8Array(data) };
};

/** What the website's codec says the wand must hold after collecting a spot. */
function collected(records, year, spotId) {
  return buildWandWritePlan(records, { kind: "spot", year, spotId }).records;
}

const hex = (data) => Buffer.from(data).toString("hex");

async function assertTag(rig, records, message) {
  const expected = encodeTag(records);
  const { memory } = await rig.readTag();
  assert.equal(hex(memory.subarray(0, expected.length)), hex(expected), message);
}

async function assertUntouched(rig, before, message) {
  const { memory } = await rig.readTag();
  assert.equal(hex(memory), hex(before.memory), message);
}

/**
 * Reads the tag via the RC522 right after a lifted write and verifies that
 * every 4-byte page holds strictly either its original or its intended bytes.
 */
async function assertHalfWritten(rig, beforeMemory, expectedRecords, message) {
  const { memory } = await rig.readTag();
  const target = new Uint8Array(beforeMemory.length);
  target.set(encodeTag(expectedRecords));
  for (let offset = 0; offset < memory.length; offset += 4) {
    const page = hex(memory.subarray(offset, offset + 4));
    const orig = hex(beforeMemory.subarray(offset, offset + 4));
    const dest = hex(target.subarray(offset, offset + 4));
    assert.ok(
      page === orig || page === dest,
      `${message}: page ${4 + offset / 4} held ${page}, neither original ${orig} nor intended ${dest}`,
    );
  }
}

/** Every value from 0 to `last`, or an even selection when that takes too long. */
function choose(last, limit) {
  if (last < limit) return Array.from({ length: last + 1 }, (_, value) => value);
  return [
    ...new Set(
      Array.from({ length: limit }, (_, index) => Math.round((index * last) / (limit - 1))),
    ),
  ];
}

async function refuses(rig, before, outcome) {
  const tap = await rig.tap();
  assert.equal(tap.outcome, outcome);
  assert.equal(tap.writes, 0, "nothing is written");
  await assertUntouched(rig, before, "the wand is unchanged");
}

const liftedWands = {
  "a new hunt year": [url, meta, hunt(2025, 1, 2, 3)],
  "another spot in the same year": [url, meta, hunt(YEAR, 1)],
  // The message grows past 254 bytes, which moves everything by two bytes.
  "a message that has to move": [contact(185), meta, hunt(2025, 1)],
  "a damaged hunt record": [
    url,
    { recordType: `x-hunt:${YEAR}`, data: bytes(1, 2) },
    meta,
  ],
};

export const scenarios = [
  {
    name: "collects a spot once and keeps everything else",
    async run(rig) {
      const records = [url, meta, hunt(2025, 1, 64)];
      await rig.configure({ year: YEAR, spot: 3 });
      await rig.writeRecords(records);

      assert.equal((await rig.tap()).outcome, "collected");
      await assertTag(rig, collected(records, YEAR, 3), "the wand holds the new spot");
      const tag = await rig.readTag();
      assert.deepEqual(decodeWandRecords(tag.records).hunts, { 2025: [1, 64], 2026: [3] });
      await refuses(rig, tag, "already collected");
    },
  },
  {
    name: "completes a ten-spot hunt",
    async run(rig) {
      await rig.writeRecords([url, meta]);
      let records = [url, meta];
      for (let spot = 1; spot <= 10; spot += 1) {
        await rig.configure({ year: YEAR, spot });
        assert.equal((await rig.tap()).outcome, "collected", `spot ${spot}`);
        records = collected(records, YEAR, spot);
      }
      await assertTag(rig, records, "all ten spots are on the wand");
    },
  },
  {
    name: "collects the first and last possible spot",
    async run(rig) {
      let records = [url, meta];
      await rig.writeRecords(records);
      for (const spot of [1, 64]) {
        await rig.configure({ year: YEAR, spot });
        assert.equal((await rig.tap()).outcome, "collected", `spot ${spot}`);
        records = collected(records, YEAR, spot);
        await assertTag(rig, records, `spot ${spot} is on the wand`);
      }
    },
  },
  {
    name: "handles a wand that stays on the box once",
    async run(rig) {
      await rig.configure({ year: YEAR, spot: 5 });
      await rig.writeRecords([url, meta]);
      assert.equal((await rig.tap()).outcome, "collected");
      assert.deepEqual(await rig.keepHolding(rig.settleMs * 6), []);
    },
  },
  {
    name: "refuses wands that are not set up",
    async run(rig) {
      await rig.configure({ year: YEAR, spot: 3 });
      const wands = {
        "new tag": bytes(0x03, 0x00, 0xfe),
        "erased tag": bytes(),
        "no owner details": encodeTag([url]),
        "two sets of owner details": encodeTag([url, meta, meta]),
        "damaged length": bytes(0x03, 0xff, 0x7f, 0xff, 0xfe),
      };
      for (const [name, data] of Object.entries(wands)) {
        const before = await rig.writeTag(data);
        await refuses(rig, before, "not set up").catch((error) => {
          throw new Error(`${name}: ${error.message}`, { cause: error });
        });
      }
    },
  },
  {
    name: "fills a wand to the last byte, and refuses one byte more",
    async run(rig) {
      await rig.configure({ year: YEAR, spot: 7 });
      const { memory } = await rig.readTag();
      const wand = (size) => [url, meta, contact(size)];
      const fits = (size) =>
        encodeTag(collected(wand(size), YEAR, 7)).length <= memory.length;
      let size = 256;
      while (fits(size + 1)) size += 1;

      const full = await rig.writeRecords(wand(size + 1));
      await refuses(rig, full, "no room");
      await rig.writeRecords(wand(size));
      assert.equal((await rig.tap()).outcome, "collected");
      await assertTag(rig, collected(wand(size), YEAR, 7), "the full wand is intact");
    },
  },
  {
    name: "writes nothing until the box is configured",
    async run(rig) {
      await rig.configure({ year: YEAR, spot: 3 });
      const before = await rig.writeRecords([url, meta]);
      await rig.box.ask("test:forgetConfig", /^TEST:OK forgetConfig/);
      try {
        await refuses(rig, before, "not configured");
      } finally {
        await rig.configure({ year: YEAR, spot: 3 });
      }
    },
  },
  {
    name: "remembers its settings after a restart",
    async run(rig) {
      await rig.configure({ year: 2031, spot: 42 });
      await rig.restartBox();
      assert.deepEqual(await rig.config(), { year: 2031, spot: 42 });
    },
  },
  {
    name: "survives a line that is too long",
    async run(rig) {
      await rig.configure({ year: YEAR, spot: 9 });
      await rig.box.ask("x".repeat(600), /^ERROR: line too long/);
      assert.deepEqual(await rig.config(), { year: YEAR, spot: 9 });
    },
  },
  ...Object.entries(liftedWands).map(([name, records]) => ({
    name: `finishes a wand lifted too early: ${name}`,
    async run(rig, { liftPoints }) {
      await rig.configure({ year: YEAR, spot: 3 });
      await rig.writeRecords(records);
      const complete = await rig.tap();
      assert.equal(complete.outcome, "collected", "without lifting");
      const expected = collected(records, YEAR, 3);

      const points = choose(complete.writes, liftPoints);
      for (const liftAfter of points) {
        const at = `lifted after write ${liftAfter} of ${complete.writes}`;
        const before = await rig.writeRecords(records);
        assert.equal((await rig.tap({ liftAfter })).outcome, "try again", at);
        await assertHalfWritten(rig, before.memory, expected, `${at}, mid-write analysis`);
        assert.equal((await rig.tap()).outcome, "collected", `${at}, second tap`);
        await assertTag(rig, expected, `${at}, final wand`);
      }
      return `${points.length} of ${complete.writes + 1} lift points`;
    },
  })),
  {
    // If an external writer (such as a phone) edits the wand after a lifted
    // write, the box must not clobber the newer Record 1 with stale recovery data.
    name: "keeps newer content rewritten externally after an interrupted tap",
    async run(rig) {
      const initial = [url, meta, hunt(2025, 1, 2, 3)];
      const edited = [contact(20), meta, hunt(2025, 1, 2, 3)];
      await rig.configure({ year: YEAR, spot: 3 });
      await rig.writeRecords(initial);
      assert.equal((await rig.tap({ liftAfter: 1 })).outcome, "try again");

      // RC522 acts as an external writer (phone) changing Record 1.
      await rig.writeRecords(edited);
      assert.equal((await rig.tap()).outcome, "collected");
      await assertTag(
        rig,
        collected(edited, YEAR, 3),
        "the externally updated Record 1 survives recovery",
      );
    },
  },
  {
    // The box forgets an unfinished write when it loses power. The wand may
    // then need repair, but the box must never claim a spot it did not write.
    name: "stays honest after a lift followed by a power cut",
    async run(rig, { powerCuts }) {
      const records = liftedWands["a new hunt year"];
      await rig.configure({ year: YEAR, spot: 3 });
      await rig.writeRecords(records);
      const { writes } = await rig.tap();
      const points = choose(writes, powerCuts);
      let needRepair = 0;
      for (const liftAfter of points) {
        const at = `power cut after write ${liftAfter} of ${writes}`;
        await rig.writeRecords(records);
        assert.equal((await rig.tap({ liftAfter })).outcome, "try again", at);
        await rig.restartBox();
        const { outcome } = await rig.tap();
        if (outcome === "not set up") {
          needRepair += 1;
          continue;
        }
        assert.match(outcome, /^(already )?collected$/, at);
        await assertTag(rig, collected(records, YEAR, 3), at);
      }
      return `${needRepair} of ${points.length} wands needed repair`;
    },
  },
];
