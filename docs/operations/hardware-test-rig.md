# Hardware test rig

Two boards and one tag that stay plugged in, so the spot box can be tested without anyone moving a wand. The spot box board stays as close to production firmware as possible — adding only RF field gating, lift simulation, signal checks, and restarts under `-DHUNT_TEST_RIG`. All tag writing, fixture seeding, and independent readback verification live on the second board, the test helper (D1 Mini + RC522).

The rig runs the full 15-scenario suite and 64-spot soak tests on real boards, with the RC522 helper seeding and verifying every byte and the PN532 spot box exercising only its normal production collection path.

## Parts

| Part | Role |
| --- | --- |
| LOLIN C3 Mini and PN532 | Spot box |
| LOLIN D1 Mini (ESP8266) and RC522 | Test helper |
| One NTAG215 card or sticker | The wand. It is wiped again and again. |

An NTAG215 reads more easily than a glass ampoule and holds 496 bytes of NDEF data. Use an NTAG216 card to test the largest wands. Ordinary access cards are often MIFARE Classic, which does not work here; the helper then reports `wrong kind of tag`.

## Wiring

Wire the C3 Mini as described in [developer-build-and-deploy.md](developer-build-and-deploy.md#wiring). Wire the helper like this:

| RC522 | D1 Mini v4 | Older D1 Mini |
| --- | --- | --- |
| SDA (SS) | 4 | D2 |
| SCK | 14 | D5 |
| MOSI | 13 | D7 |
| MISO | 12 | D6 |
| RST | 5 | D1 |
| 3.3V (never 5V) | 3.3V | 3V3 |
| GND | GND | G |

The v4 board is labelled with chip pin numbers, older boards with D numbers. Pin 4 on a v4 is D2, not D4. Leave the RC522 IRQ pin unconnected.

Lay the tag flat between the two antennas with 1 to 2 cm on each side. Use plastic or cardboard as spacers, never metal. Only one reader is on at a time.

A 3D-printed jig can hold the readers and the tag at adjustable distances. See [the jig's print note](../../tools/rig/jig/README.md).

## First use

Run these from the repository root with both boards plugged in over USB data cables:

```powershell
npm install
npm run rig -- setup    # find and remember the two boards
npm run rig -- flash    # build and flash both
npm run rig -- check    # both readers should see the tag at least 98% of the time
npm run rig -- tag      # register the tag that may be wiped
```

If `setup` cannot open the C3 Mini's port, the program already on it is blocking USB. Hold button 9, tap RST, let go of button 9, and run `setup` again. If the port is blocked again when `flash` runs, repeat the buttons and run `flash`.

Move the tag or readers until `check` calls both signals good, then tape everything down. Building the helper needs the `esp8266:esp8266` core 3.1.2 and the `MFRC522` library 1.4.12.

## Running tests

```powershell
npm run rig -- test                # every test, with a selection of lift points
npm run rig -- test --thorough     # lift the wand after every single page write
npm run rig -- test lifted         # only tests with "lifted" in their name
npm run rig -- soak --rounds 5     # collect all 64 spots, five times
npm run rig -- restore             # put the normal firmware back on the box
npm run test:rig                   # the same tests against the simulator, also run in CI
```

Expected results come from the website's wand codec, so every test also checks that the website and the spot box agree. `tools/rig/.local/last-run.log` holds everything both boards said. The scenarios live in `tools/rig/scenarios.mjs`.

## Safety

- Boards are recognised by their USB socket and chip address. `flash` refuses any other board.
- The rig writes only to the registered tag, and never to the lock bits.
- **Never use the test build at an event.** It keeps its reader off until the test runner turns it on, and it says `TEST BUILD` when it starts. Run `npm run rig -- restore` before using the C3 Mini in a real box.

## What the rig cannot show

- How well a glass ampoule in a wooden wand reads through the real box.
- A tag losing power in the middle of writing a single page. The rig lifts the wand between page writes.
- Bluetooth setup, and Web NFC on a phone.
- Whether lights and sounds make sense to a child.
