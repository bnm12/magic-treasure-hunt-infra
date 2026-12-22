# Project overview and current state

Tryllestavsprojekt is an offline treasure hunt for children. A child finds a magic spot, taps a personal NFC wand at the spot box, and later scans the wand on the website to see progress and hints. Progress lives on the wand, so the hunt requires no central server or user accounts.

## Goals, strengths, and scope

The first real event is a small demo in October 2027 with about 10 magic spots and roughly 100 wands. No live wands exist yet. The 2025 and 2026 hunts in this repository are demo content. The project serves the owner's event first and may later become a template for other organisers.

Strengths:

- Spot boxes record progress completely offline.
- One wand carries multiple hunt years and remains usable outside the hunt through Record 1.
- Hunt content lives in static repository files without a backend database.
- The website UI supports Danish and English, and adding another language requires only a new locale file and registration.

Accepted constraints:

- iPhones cannot scan wands in the browser through Web NFC. Events provide a shared Android scanning station for participants without an Android phone.
- The management app at `/management/` has no password. This is accepted because wand metadata is a write gate rather than cryptographic security, as recorded in [ADR 0002](../adr/0002-metadata-validation-write-gate.md).
- The website should work offline after one online visit. Spot boxes always work offline.

## Core loop

1. Find a magic spot.
2. Tap the wand at the spot box.
3. The spot box writes the collected spot offline.
4. Scan the wand on the main website on an Android phone.
5. View collected spots, hints for undiscovered spots, and prior hunt years.

## Repository map

| Path | Responsibility |
| --- | --- |
| `website/` | Main website, management app, hunt catalog, Web NFC, Web Serial, and Web Bluetooth |
| `website/public/hunts/` | Static yearly hunt definitions and images |
| `arduino/esp32/` | ESP32-C3 / LOLIN C3 Mini spot box firmware and native C++ host tests |
| `tools/` | Native test runner and shared wand fixture generator |
| `docs/reference/` | Product, hardware, protocol, and architecture references |
| `docs/operations/` | Developer build, event organiser, and documentation guides |
| `docs/adr/` | Accepted architecture decision records |
| `.github/instructions/` | Contributor and agent rules |

## What exists today

- **Main website.** Served at `/` with **Hunt**, **Archive**, and **Toybox** tabs. It reads wands on Android Chrome over Web NFC, renders progress and hints from static hunt files, switches between Danish and English with English as fallback, installs as a PWA when supported, and writes Record 1 actions in **Toybox**. Temporary **Admin Tools** for **Initialize Wand** and **Unlock Test Treasure** still live in **Toybox**.
- **Management app.** Served at `/management/` with **Wand Workshop** for initialising blank wands over Web NFC and **Spot Configurator** for configuring spot boxes over USB Web Serial or Web Bluetooth. Today, initialising a wand writes fresh records without checking for existing progress.
- **Spot box firmware.** Runs on a LOLIN C3 Mini with a PN532 over I2C, using the portable C++ codec and `SpotWriter` interrupted-write recovery. Outcomes are logged over serial and Bluetooth only.
- **Verification status.** Website Vitest tests and native C++ host tests cover the codec, simulated interrupted writes, hunt catalog, NFC session lifecycle, and serial/Bluetooth transports. No real phone or physical spot box test of the recent changes has been run yet.

## Planned, not built

- Light and sound feedback on spot boxes.
- Moving **Initialize Wand** and **Unlock Test Treasure** out of the public **Toybox** tab into the management app, leaving the main website writing only Record 1.
- A **Repair wand** page in management to set the owner name and collected spots, remove wrong spots, and rebuild a lost wand.
- Preserving existing progress when re-initialising a used wand, with erasing as a separate confirmed action.
- Per-language hunt files using one `hunt.json` per year for spots and images, plus `da.json` and `en.json` with Danish as fallback.
- Reliable offline website support after one online visit. Today's service workers cache only the HTML shell, manifests, and icons on install, not bundled scripts, stylesheets, or hunt assets.
- A possible native app shim for iPhones that emulates Web NFC.
- A pre-event rehearsal with all 10 spot boxes, real wands, and the shared Android scanning station, testing early wand lifts, repeated taps, a nearly full wand, and a phone in flight mode.

## Canonical references

- Vision, wand hardware, and scanner support: [vision-and-wand-hardware.md](vision-and-wand-hardware.md)
- Wand wire contract: [wand-nfc-data-contract.md](wand-nfc-data-contract.md)
- System architecture and module ownership: [system-architecture-and-data-flows.md](system-architecture-and-data-flows.md)
- Developer build and firmware guide: [developer-build-and-deploy.md](../operations/developer-build-and-deploy.md)
- Event organiser runbook: [organiser-runbook.md](../operations/organiser-runbook.md)
- Hunt content guide: [`website/public/hunts/README.md`](../../website/public/hunts/README.md)
- Documentation maintenance: [documentation-maintenance.md](../operations/documentation-maintenance.md)
