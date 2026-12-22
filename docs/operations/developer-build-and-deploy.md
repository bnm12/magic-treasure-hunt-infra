# Developer build and deploy

This guide covers website development, automated tests, ESP32-C3 firmware builds, and deployment. For non-technical event setup and volunteer support, see [organiser-runbook.md](organiser-runbook.md). For hardware targets and retired platforms, see [vision-and-wand-hardware.md](../reference/vision-and-wand-hardware.md).

## Prerequisites

- Node.js and npm for the website and native host tests.
- Arduino CLI with the ESP32 board package for spot box firmware.
- Chrome on Android for Web NFC testing.
- A LOLIN C3 Mini, a PN532 reader, a USB-C cable, and NTAG216 test tags.

## Website and native codec commands

Run these commands from the repository root:

```bash
npm install
npm test
npm run test:website
npm run test:native
npm run build
npm run dev
npm run generate:fixtures
```

- `npm install` installs the website workspace dependencies and the pinned `@zigc/cli` host compiler.
- `npm test` runs `npm run test:website` for Vitest, `npm run test:native` for the native C++ tests compiled with Zig, and `npm run test:rig` for the simulated hardware tests. None of them requires a browser or physical hardware.
- `npm run dev` starts the Vite HTTPS dev server using `mkcert` on port 5173. Restart it if you add a new hunt year folder under `website/public/hunts/`.
- `npm run build` type-checks the `.ts` and `.vue` files with `vue-tsc` and builds the static site into `website/dist/`, including both the main website and `/management/`.
- `npm run generate:fixtures` regenerates `arduino/esp32/native/generated/wand_fixtures.h` from `website/src/utils/test-fixtures/wand-ledger-codec.json`. Run it after changing the shared fixture file.

The native test runner in `tools/run-wand-native-tests.mjs` compiles and runs `WandNdefCodec.cpp`, `SpotWriter.cpp`, and `LineBuffer.h` without Arduino, BLE, EEPROM, or JSON dependencies. `spot_writer_test.cpp` simulates lifting a wand after every page write and checks that the next tap completes it.

`npm run test:rig` runs the hardware test scenarios against a simulator. With the two test boards plugged in, the same scenarios run on real hardware; see [hardware-test-rig.md](hardware-test-rig.md).

## Deployment and localization

Pushing changes to `website/**`, `package.json`, or `package-lock.json` on `main` triggers `.github/workflows/website-static.yml`, which runs `npm ci --include=optional`, `npm test`, and `npm run build`, then deploys `website/dist` to GitHub Pages. Pull requests run the same checks without deploying.

Changes under `arduino/**` or `tools/**` trigger `.github/workflows/firmware.yml`, which runs the native and simulated rig tests and compiles the spot box firmware with ESP32 core 3.3.7, its test build, and the test helper firmware. It never deploys.

UI translations live in `website/src/locales/en.json` and `website/src/locales/da.json`, with English as the current UI fallback. Keep key sets identical across locale files. Hunt titles, spot names, hints, and images live in `website/public/hunts/<YYYY>/`; see [`website/public/hunts/README.md`](../../website/public/hunts/README.md).

For browser debugging guidelines, see [dev-debugging.instructions.md](../../.github/instructions/dev-debugging.instructions.md).

## Spot box firmware

The firmware lives in `arduino/esp32/esp32.ino` for the LOLIN C3 Mini. Check the exact board FQBN installed in your Arduino CLI environment:

```powershell
arduino-cli board listall | findstr /I "LOLIN C3 Mini"
```

Compile, upload, and monitor using the port reported by `arduino-cli board list`:

```powershell
arduino-cli compile --fqbn esp32:esp32:lolin_c3_mini arduino/esp32
arduino-cli upload --fqbn esp32:esp32:lolin_c3_mini --port COM3 arduino/esp32
arduino-cli monitor --port COM3 --config baudrate=115200
```

### Wiring

```text
LOLIN C3 Mini GPIO8  -> PN532 SDA
LOLIN C3 Mini GPIO10 -> PN532 SCL
LOLIN C3 Mini 3V3    -> PN532 VCC
LOLIN C3 Mini GND    -> PN532 GND
```

`GPIO9` is the boot button used to enable Bluetooth advertising as `NFC Config`. `GPIO7` drives the onboard LED while the PN532 is missing. Board v1.0.0 has a plain LED there and v2.1.0 has an RGB LED, which the current on/off code does not drive correctly. Set the PN532 breakout switches to I2C mode and keep the wires short.

### Libraries

Install the `PN532` and `PN532_I2C` folders from [elechouse/PN532](https://github.com/elechouse/PN532) at commit `12663d9dc35e081277750f11fcbfc57e693b8768`, the revision CI compiles against. `Wire`, `EEPROM`, and the BLE headers come with the ESP32 Arduino core. The sketch uses `WandNdefCodec.*` and `SpotWriter.*` directly and needs no MFRC522 or legacy NDEF library.

## Hardware verification checklist

Recent changes have been verified only with automated host tests. No real phone or physical spot box test of the recent changes has been run yet. Before field deployment:

1. Run `npm test` and `npm run build`.
2. Compile and upload `arduino/esp32/esp32.ino`.
3. Initialise a test wand in `/management/` on Android Chrome.
4. Configure the spot box with the intended year and spot ID. An unconfigured box refuses to write.
5. Tap the wand on the spot box and check `SUCCESS` in the terminal.
6. Scan the wand on the main website in Android Chrome and confirm Record 1, metadata, and prior years remain intact.

## Troubleshooting

**PN532 not detected.** Verify I2C mode, SDA and SCL pins, 3.3 V power, shared ground, and short wires. Power-cycle the board first. `esp32.ino` attempts I2C bus recovery and retries every 2 seconds. While idle it also checks the reader every 5 seconds, so a reader that drops out later is retried the same way.

**Web NFC unavailable.** Use Chrome on Android over HTTPS or localhost. Desktop browsers and iPhones do not support Web NFC.

**Spot box logs `NOT SET UP`.** Initialise the wand first. Missing or malformed `x-hunt:meta` blocks dependent writes by design.

**Spot box logs `NO ROOM`.** Nothing was written. Shorten Record 1 in **Toybox** and tap again.

**Spot box logs `TRY AGAIN`.** Tap the same wand on the same spot box before presenting another wand so `SpotWriter` can finish an interrupted write. If the box lost power or started writing to another wand first, inspect the wand before writing again.

See [wand-nfc-data-contract.md](../reference/wand-nfc-data-contract.md) for all wire rules.
