---
name: hardware-test-rig
description: Operate, troubleshoot, and benchmark the physical NFC hardware test rig. Use when flashing or testing real C3 Mini and D1 Mini boards, diagnosing PN532 or RC522 read and write failures, or measuring and tuning spot box tap latency on real hardware.
---

# Hardware test rig and performance testing

Read [docs/operations/hardware-test-rig.md](../../../docs/operations/hardware-test-rig.md) for wiring, setup, and command syntax. Read [TROUBLESHOOTING.md](TROUBLESHOOTING.md) whenever a board fails to connect, drops reads, rejects writes, or stalls on serial output.

## Working rules

Keep all test-fixture writing, seeding, and independent verification on the RC522 test helper (`arduino/test-helper/`). Keep the spot box (`arduino/esp32/`) as close to production firmware as possible: `-DHUNT_TEST_RIG` should only gate the RF field (`present`/`away`), simulate mid-write wand lifts (`liftAfter`), report signal/write counts, and trigger config-forget/restarts — never add tag-seeding or custom write helpers to the spot box.

Keep the two readers mutually exclusive. The spot box turns its RF field off with `test:away` before the test helper runs, and the test helper turns its antenna off after every command.

Run `npm run rig -- restore` before using a spot box at an event. A `HUNT_TEST_RIG` build keeps its reader off until commanded, so never deploy it.

Write only to the registered test tag UID inside user memory pages 4 through the capacity end. Leave pages 0 through 3 and lock bytes untouched.

Power the RC522 from 3.3 V only. Its absolute maximum supply rating is 4.0 V.

## Pre-flight and flashing

Complete every step below before running real hardware tests.

1. Verify that both boards are connected and no monitor or serial terminal holds their COM ports. `tools/rig/.local/rig.json` maps the spot box and test helper by USB device ID and chip MAC address. Run `npm run rig -- setup` if `rig.json` is missing or a board changed USB socket.
2. Run `npm test` before flashing firmware changes. All website tests, native C++ tests, and simulated rig scenarios must pass first.
3. Compile both ESP32 builds with `arduino-cli` using `--warnings default` before uploading, matching `.github/workflows/firmware.yml`. Zero new warnings may appear in repository code.
4. Flash the changed board with `npm run rig -- flash box` or `npm run rig -- flash helper`.
5. Run `npm run rig -- check`. Both readers must pass at 98 percent or higher on 50 reads before trusting test results, and the helper should be able to seed/write and read back the registered test tag. If the test helper sits slightly below 98 percent while the spot box sits at 100 percent, check [TROUBLESHOOTING.md](TROUBLESHOOTING.md) before moving hardware.

Done when both boards answer `hello`, `npm test` passes, and `npm run rig -- check` confirms signal strength on both readers.

## Running hardware verification

1. Run `npm run rig -- test` for the standard 15-scenario hardware suite. Run `npm run rig -- test --thorough` after changing `SpotWriter` page write order or recovery logic so the rig lifts the wand after every single page write.
2. Inspect `tools/rig/.local/last-run.log` immediately on any failure. The log records every timestamped line sent to and received from both boards. Diagnose from the exact log lines before changing code or moving boards.
3. Run `npm run rig -- soak --rounds 2` after reliability or timing changes. Two rounds collect 128 consecutive spots across two full 64-spot hunts.

Done when all 15 scenarios pass in `npm run rig -- test` and `npm run rig -- soak --rounds 2` finishes with 0 repeated taps.

## Performance testing loop

Measure on real hardware before editing firmware. Simulator timings hide I2C transfer cost, RF activation delay, and EEPROM write time.

1. Capture a baseline with the unmodified firmware flashed on the spot box.
   - Run `npm run rig -- test` and record the per-scenario times, especially `completes a ten-spot hunt` and `fills a wand to the last byte, and refuses one byte more`.
   - Run `npm run rig -- soak --rounds 2` and record typical latency, slowest latency, and repeated tap count.
   - Extract per-tap latency in milliseconds from `tools/rig/.local/last-run.log` by measuring each `test:present` line to its matching `SUCCESS:` or `ALREADY COLLECTED:` line. Record same-year writes, new-year appends, and already-collected reads separately.
2. Change one performance lever at a time. Typical levers on the spot box are I2C clock frequency, PN532 passive activation retries, redundant `TagPages::read` calls in `SpotWriter`, compiler optimization flags, and loop polling intervals.
3. Verify the change on host tests first with `npm test` and both `arduino-cli` builds. Add or update a native C++ count assertion in `arduino/esp32/native/spot_writer_test.cpp` when reducing RF reads or writes.
4. Flash the spot box with `npm run rig -- flash box` and re-run both `npm run rig -- test` and `npm run rig -- soak --rounds 2`.
5. Compare the new numbers against the baseline. Keep a change only when all 15 hardware tests pass, soak completes with 0 repeated taps, and latency or responsiveness measurably improves without raising retries.

Current hardware reference baseline for this rig, measured on a LOLIN C3 Mini with a PN532 at 400 kHz I2C (direct I2C transport + NTAG21x `FAST_READ`) and an NTAG215 tag:

- Same-year spot write takes 62 to 64 ms in the rig (58 to 59 ms on-box after `test:present`).
- New-year append write (8 pages) takes 137 to 143 ms (132 to 139 ms on-box).
- Already-collected read takes 48 ms (44 ms on-box).
- 128-tap soak runs at 63 ms typical and 143 ms slowest with 0 repeated taps.
- 10-spot hunt scenario finishes in about 8.6 s.

Done when before-and-after measurements from `npm run rig -- test`, `npm run rig -- soak --rounds 2`, and `tools/rig/.local/last-run.log` prove the change is faster and passes all 15 hardware tests with 0 soak retries.
