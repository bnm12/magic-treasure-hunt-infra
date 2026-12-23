import { decodeTag, encodeTag } from "../ndef.mjs";
import { sleep } from "./links.mjs";

const OUTCOMES = {
  SUCCESS: "collected",
  "ALREADY COLLECTED": "already collected",
  "TRY AGAIN": "try again",
  "NOT SET UP": "not set up",
  "NO ROOM": "no room",
  "NOT CONFIGURED": "not configured",
};
const OUTCOME_LINE = new RegExp(`^(${Object.keys(OUTCOMES).join("|")}):`);
const HELPER_WRITE_BYTES = 64;
const BOX_WRITE_BYTES = 32;

function sameBytes(left, right) {
  return Buffer.compare(Buffer.from(left), Buffer.from(right)) === 0;
}

/** The spot box, the test helper, and the one tag between them. */
export class Rig {
  constructor({ box, helper, settleMs }, tagUid) {
    this.box = box;
    this.helper = helper;
    this.settleMs = settleMs;
    this.tagUid = tagUid;
    this.writeViaBox = false;
  }

  async connect() {
    const [box, helper] = await Promise.all([
      this.box.greet("test:hello", /^TEST:OK hello reader=(ok|missing)/),
      this.helper.greet("hello", /^OK hunt-test-helper chip=(\S+) reader=(\S+)/),
    ]);
    if (box[1] !== "ok") {
      throw new Error("The spot box cannot find its PN532. Check its wiring and I2C switches.");
    }
    if (["00", "ff"].includes(helper[2])) {
      throw new Error("The test helper cannot find its RC522. Check its wiring.");
    }
    await this.takeAway();
    return { chip: helper[1], reader: helper[2] };
  }

  async close() {
    await Promise.allSettled([this.box.close(), this.helper.close()]);
  }

  // ── Spot box ──────────────────────────────────────────────────────────────

  async takeAway() {
    await this.box.ask("test:away", /^TEST:OK away/);
    // The box handles a wand once until it has been gone for 450 ms.
    await sleep(this.settleMs);
  }

  async configure({ year, spot }) {
    await this.box.ask(`setYear:${year}`, /^OK: Config saved/);
    await this.box.ask(`setSpot:${spot}`, /^OK: Config saved/);
  }

  async config() {
    const match = await this.box.ask("getConfig", /^CONFIG:(\d+),(\d+)/);
    return { spot: Number(match[1]), year: Number(match[2]) };
  }

  /**
   * Holds the wand to the box and returns what the box reported.
   * `liftAfter` takes it away again after that many page writes.
   */
  async tap({ liftAfter } = {}) {
    await this.takeAway();
    if (liftAfter !== undefined) {
      await this.box.ask(`test:liftAfter:${liftAfter}`, /^TEST:OK liftAfter/);
    }
    this.box.clear();
    const started = performance.now();
    this.box.send("test:present");
    const match = await this.box.expect(OUTCOME_LINE, 10000);
    const elapsedMs = performance.now() - started;
    const writes = await this.box.ask("test:writes", /^TEST:OK writes (\d+)/);
    return { outcome: OUTCOMES[match[1]], writes: Number(writes[1]), elapsedMs };
  }

  /** Keeps the wand on the box and returns any further outcomes. */
  async keepHolding(ms) {
    this.box.clear();
    await sleep(ms);
    return this.box.pending.filter((line) => OUTCOME_LINE.test(line));
  }

  async restartBox() {
    await this.box.ask("test:restart", /^TEST:OK restart/);
    await this.box.reopen();
    await this.box.greet("test:hello", /^TEST:OK hello reader=ok/);
    await this.takeAway();
  }

  // ── Test helper ───────────────────────────────────────────────────────────

  // One failed radio exchange is normal, so try again before giving up.
  async askHelper(command, pattern, timeoutMs) {
    for (let attempt = 1; ; attempt += 1) {
      const answer = await this.helper.ask(command, /^(OK|ERR) ?(.*)/, timeoutMs);
      if (answer[1] === "OK") {
        const match = pattern.exec(answer[2]);
        if (match) return match;
      }
      if (attempt === 3) {
        throw new Error(`The test helper answered "${answer[0].slice(0, 80)}" to "${command.slice(0, 40)}"`);
      }
    }
  }

  async readTag() {
    await this.box.ask("test:away", /^TEST:OK away/);
    const match = await this.askHelper("read", /^([0-9a-f]{14}) (\d+) ([0-9a-f]+)$/);
    const memory = new Uint8Array(Buffer.from(match[3], "hex"));
    if (memory.length !== Number(match[2])) {
      throw new Error("The test helper sent an incomplete tag.");
    }
    return { uid: match[1], memory, records: decodeTag(memory) };
  }

  async writeChunkViaBox(firstPage, bytes) {
    const hex = Buffer.from(bytes).toString("hex");
    for (let attempt = 1; ; attempt += 1) {
      const answer = await this.box.ask(
        `test:write ${this.tagUid} ${firstPage} ${hex}`,
        /^TEST:(OK|ERR) ?(.*)/,
        5000,
      );
      if (answer[1] === "OK") return;
      if (attempt === 3) {
        throw new Error(`The spot box could not prepare the tag (${answer[0]}).`);
      }
    }
  }

  /** Makes the tag hold exactly these bytes, followed by zeros. */
  async writeTag(bytes) {
    const before = await this.readTag();
    if (before.uid !== this.tagUid) {
      throw new Error(
        `Tag ${before.uid} is not the registered test tag, so nothing was written.`,
      );
    }
    if (bytes.length > before.memory.length) {
      throw new Error("This test does not fit on the tag.");
    }
    const target = new Uint8Array(before.memory.length);
    target.set(bytes);

    if (!this.writeViaBox) {
      try {
        for (let start = 0; start < target.length; start += HELPER_WRITE_BYTES) {
          const wanted = target.subarray(start, start + HELPER_WRITE_BYTES);
          if (sameBytes(wanted, before.memory.subarray(start, start + HELPER_WRITE_BYTES))) continue;
          const hex = Buffer.from(wanted).toString("hex");
          await this.askHelper(`write ${this.tagUid} ${4 + start / 4} ${hex}`, /^written/);
        }
      } catch {
        // Weak RC522 modules can read reliably but fail EEPROM writes; fall back
        // to preparing the tag via the box's PN532 while still verifying reads on
        // the independent RC522.
        this.writeViaBox = true;
      }
    }

    if (this.writeViaBox) {
      for (let start = 0; start < target.length; start += BOX_WRITE_BYTES) {
        const wanted = target.subarray(start, start + BOX_WRITE_BYTES);
        if (sameBytes(wanted, before.memory.subarray(start, start + BOX_WRITE_BYTES))) continue;
        await this.writeChunkViaBox(4 + start / 4, wanted);
      }
      await this.takeAway();
    }

    const after = await this.readTag();
    if (!sameBytes(after.memory, target)) {
      throw new Error("The test helper could not prepare the tag.");
    }
    return after;
  }

  writeRecords(records) {
    return this.writeTag(encodeTag(records));
  }

  // ── Signal ────────────────────────────────────────────────────────────────

  async measureSignal(count) {
    await this.takeAway();
    const helper = await this.askHelper(`signal ${count}`, /^(\d+)\//, 30000);
    const box = await this.box.ask(
      `test:signal:${count}`,
      /^TEST:OK signal (\d+)\//,
      count * 1100 + 5000,
    );
    return { helper: Number(helper[1]) / count, box: Number(box[1]) / count };
  }
}
