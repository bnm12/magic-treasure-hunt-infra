import { parseArgs } from "node:util";
import * as boards from "./boards.mjs";
import { openBoards, openSimulator, startLog } from "./links.mjs";
import { Rig } from "./rig.mjs";
import { scenarios } from "./scenarios.mjs";

const USAGE = `Usage: npm run rig -- <command>

  setup                 Find and remember the two test boards
                        (--box COM5 --helper COM6 to choose them yourself)
  flash [box|helper]    Build and flash the test firmware, both by default
  restore               Put the normal firmware back on the spot box
  check                 Check the wiring and how well each reader sees the tag
  tag                   Register the tag on the rig as the one that may be wiped
                        (--force when it already holds data)
  test [words]          Run the tests, or only those whose name has these words
                        (--thorough tries every moment to lift the wand)
                        (--simulate runs without any boards)
  soak                  Collect all 64 spots over and over (--rounds 5)`;

const GOOD_SIGNAL = 0.98;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    box: { type: "string" },
    helper: { type: "string" },
    force: { type: "boolean", default: false },
    simulate: { type: "boolean", default: false },
    thorough: { type: "boolean", default: false },
    rounds: { type: "string", default: "5" },
  },
});
const [command, ...words] = positionals;

async function withRig(action, { needsTag = true } = {}) {
  const logPath = startLog();
  const { simulate } = options;
  let tagUid = null;
  if (!simulate) {
    tagUid = boards.loadConfig().tagUid ?? null;
    if (needsTag && !tagUid) {
      throw new Error("No test tag yet. Run `npm run rig -- tag` first.");
    }
  }
  const rig = new Rig(simulate ? await openSimulator() : await openBoards(boards), tagUid);
  try {
    await rig.connect();
    if (simulate) rig.tagUid = (await rig.readTag()).uid;
    return await action(rig);
  } finally {
    await rig.close();
    console.log(`Everything the boards said: ${logPath}`);
  }
}

async function check(rig) {
  const signal = await rig.measureSignal(50);
  for (const [name, share] of Object.entries(signal)) {
    const verdict = share >= GOOD_SIGNAL ? "good" : "TOO WEAK, move the tag or readers";
    console.log(`${name}: read the tag ${Math.round(share * 100)}% of the time (${verdict})`);
  }
  return Object.values(signal).every((share) => share >= GOOD_SIGNAL);
}

async function registerTag(rig) {
  const { uid, memory, records } = await rig.readTag();
  const blank = records === null
    // New tags hold an empty message: 03 00 FE.
    ? memory.every((byte) => byte === 0) || (memory[0] === 0x03 && memory[1] === 0)
    : records.every((record) => record.recordType === "empty");
  console.log(`Tag ${uid}, ${memory.length} bytes`);
  if (!blank && !options.force) {
    const contents = records?.map((record) => record.recordType).join(", ") ?? "unreadable data";
    console.log(`It already holds: ${contents}`);
    console.log("The tests wipe it. Run this again with --force if that is fine.");
    return false;
  }
  boards.saveConfig({ ...boards.loadConfig(), tagUid: uid });
  console.log("Registered. The tests will write to this tag and no other.");
  return true;
}

async function runTests(rig) {
  const all = options.simulate || options.thorough;
  const limits = {
    liftPoints: all ? Infinity : 6,
    powerCuts: all ? Infinity : 3,
  };
  const filter = words.join(" ").toLowerCase();
  const selected = scenarios.filter(({ name }) => name.toLowerCase().includes(filter));
  if (selected.length === 0) throw new Error(`No test has "${filter}" in its name.`);

  let failed = 0;
  for (const { name, run } of selected) {
    const started = Date.now();
    try {
      const note = await run(rig, limits);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`PASS ${name} (${seconds} s${note ? `, ${note}` : ""})`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL ${name}\n     ${error.message.replaceAll("\n", "\n     ")}`);
    }
  }
  console.log(`${selected.length - failed} of ${selected.length} tests passed`);
  return failed === 0;
}

async function soak(rig) {
  const rounds = Number(options.rounds);
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error("--rounds must be a whole number.");
  const year = 2026;
  const owner = [
    { recordType: "url", data: Uint8Array.from([4, ...Buffer.from("example.org/")]) },
    { recordType: "x-hunt:meta", data: Uint8Array.from([7, 234, 3, ...Buffer.from("Ada")]) },
  ];
  const times = [];
  let retries = 0;
  for (let round = 1; round <= rounds; round += 1) {
    await rig.writeRecords(owner);
    for (let spot = 1; spot <= 64; spot += 1) {
      await rig.configure({ year, spot });
      const { outcome, elapsedMs } = await rig.tap();
      if (outcome === "collected") {
        times.push(elapsedMs);
        continue;
      }
      // Weak contact may need a second tap, as it would for a child.
      if (outcome === "try again") {
        retries += 1;
        const second = await rig.tap();
        if (second.outcome === "collected") continue;
      }
      throw new Error(`Round ${round}, spot ${spot}: ${outcome}`);
    }
    const record = (await rig.readTag()).records?.at(-1);
    if (record?.recordType !== `x-hunt:${year}` || record.data.some((byte) => byte !== 0xff)) {
      throw new Error(`Round ${round}: spots are missing from the wand.`);
    }
    console.log(`Round ${round} of ${rounds}: all 64 spots collected`);
  }
  times.sort((left, right) => left - right);
  const at = (share) => Math.round(times[Math.floor((times.length - 1) * share)]);
  console.log(`Time from wand to answer: usually ${at(0.5)} ms, slowest ${at(1)} ms`);
  console.log(`Taps that had to be repeated: ${retries}`);
  return true;
}

async function flashBoards() {
  const kinds = words.length > 0 ? words : ["box", "helper"];
  if (kinds.some((kind) => !["box", "helper"].includes(kind))) throw new Error(USAGE);
  for (const kind of kinds) await boards.flash(kind);
}

const commands = {
  setup: () => boards.setUp({ box: options.box, helper: options.helper }),
  flash: flashBoards,
  restore: () => boards.flash("box", { testBuild: false }),
  check: () => withRig(check, { needsTag: false }),
  tag: () => withRig(registerTag, { needsTag: false }),
  test: () => withRig(runTests),
  soak: () => withRig(soak),
};

if (!Object.hasOwn(commands, command ?? "")) {
  console.log(USAGE);
  process.exitCode = 1;
} else {
  try {
    if ((await commands[command]()) === false) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
