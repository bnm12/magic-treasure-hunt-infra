# Hardware test rig

Two boards and one tag that stay plugged in, so the spot box can be tested without anyone moving a wand. The spot box board runs the real firmware with a few test commands added. A second board, the test helper, prepares the tag and checks what the box wrote.

The rig itself has not run on real boards yet. Its test runner has only been tested against a simulator that uses the real spot writing code.

## Parts

| Part | Role |
| --- | --- |
| LOLIN C3 Mini and PN532 | Spot box |
| LOLIN D1 Mini (ESP8266) and RC522 | Test helper |
| One NTAG215 card or sticker | The wand. It is wiped again and again. |

An NTAG215 reads more easily than a glass ampoule and holds 496 bytes of NDEF data. Use an NTAG216 card to test the largest wands.

## Wiring

Wire the C3 Mini as described in [developer-build-and-deploy.md](developer-build-and-deploy.md#wiring). Wire the helper like this:

```text
D1 Mini D2  -> RC522 SDA (SS)
D1 Mini D5  -> RC522 SCK
D1 Mini D7  -> RC522 MOSI
D1 Mini D6  -> RC522 MISO
D1 Mini D1  -> RC522 RST
D1 Mini 3V3 -> RC522 3.3V (never 5V)
D1 Mini G   -> RC522 GND
```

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
- The helper writes only to the registered tag, and never to the lock bits.
- **Never use the test build at an event.** It keeps its reader off until the test runner turns it on, and it says `TEST BUILD` when it starts. Run `npm run rig -- restore` before using the C3 Mini in a real box.

## What the rig cannot show

- How well a glass ampoule in a wooden wand reads through the real box.
- A tag losing power in the middle of writing a single page. The rig lifts the wand between page writes.
- Bluetooth setup, and Web NFC on a phone.
- Whether lights and sounds make sense to a child.
