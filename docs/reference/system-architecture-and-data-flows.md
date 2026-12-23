# System architecture and data flows

This document describes module ownership and runtime flows. For byte-level NFC rules, see [wand-nfc-data-contract.md](wand-nfc-data-contract.md). For hardware targets and scanner support, see [vision-and-wand-hardware.md](vision-and-wand-hardware.md). For what is built versus planned, see [project-overview-and-current-state.md](project-overview-and-current-state.md).

## System context

```mermaid
flowchart LR
  Child[Child] -->|finds and taps| Spot[Spot box]
  Spot -->|writes collection| Wand[Wand NFC ledger]
  Child -->|scans| Main[Main website]
  Main -->|reads| Wand
  Main -->|shows progress and hints| Child
  Organiser[Organiser] -->|edits| Assets[Static hunt assets]
  Assets --> Catalog[Hunt catalog]
  Catalog -->|validated assets and indexes| Main
  Catalog -->|validated assets and indexes| Management
  Organiser -->|configures| Management[Management app]
  Management -->|USB or Bluetooth| Spot
  Management -->|initialises| Wand
```

## Module ownership

### Website entry points

Both entry points live in `website/` and share one Vite build.

- **Main website.** Built from `website/index.html` and `App.vue` with **Hunt**, **Archive**, and **Toybox** tabs. It reads wand records over Web NFC, renders progress from static hunt assets, and writes Record 1 in **Toybox**. It never writes hunt state; see [ADR 0003](../adr/0003-website-management-write-surfaces.md).
- **Management app.** Built from `website/management/index.html` and `ManagementApp.vue` with **Wand Workshop** for wand initialisation, **Repair Wand** for correcting, rebuilding, or erasing a wand, and **Spot Configurator** for spot box setup. It has no password.

### Hunt catalog

`website/src/utils/huntCatalog.ts` owns static hunt asset discovery, validation, URL normalization, session caching, and canonical ascending indexes for hunt years and spot IDs. Both apps read it through `useHuntData.ts`. A malformed hunt produces diagnostics without hiding valid hunts. See [ADR 0007](../adr/0007-authoritative-hunt-catalog-boundary.md).

The hunt catalog describes static hunt content only. Wand data remains the source of truth for collected spots.

### Shared NFC session

Each entry point, `main.ts` and `management.ts`, creates one shared NFC store with `createNfcStore()` and provides it under `NFC_STORE_KEY`. Pages consume that store through `useNfc.ts` instead of creating independent NFC readers. `App.vue` and `ManagementApp.vue` each show one NFC banner, status toast, and permission dialog for all their pages.

- `website/src/composables/nfcSession.ts` owns Web NFC scan and write lifecycles, cancellation, and normalized failure reasons.
- `website/src/utils/wandLedgerCodec.ts` owns record normalization, decoding, diagnostics, and write planning.
- `website/src/composables/useNfc.ts` connects the session and codec to reactive Vue state.

### Spot configuration transport

`website/src/composables/spotTransport.ts` owns active connection selection, single-line command framing, streaming UTF-8 decoding, line delivery, serialized writes, and disconnect cleanup. `useSerial.ts` implements Web Serial at 115200 baud with an RTS reset, and `useBluetooth.ts` implements the Nordic UART service with 20-byte write chunks. Both sit behind the `SpotByteChannel` interface in `spotTransport.ts`.

### Spot box firmware

`arduino/esp32/` splits responsibilities into modular headers and portable C++ layers:

- `WandNdefCodec.h` and `WandNdefCodec.cpp` hold the portable C++ NDEF parser, inspector, encoder, and spot write planner.
- `SpotWriter.h` and `SpotWriter.cpp` hold the portable page-level write and interrupted-tap recovery logic.
- `SpotConfig.h`, `SpotCommandHandler.h`, `LineBuffer.h`, and `SpotFeedback.h` hold the portable configuration state, serial/BLE command router, line framing, and non-blocking audio/visual feedback hook interface (`SpotFeedback` / `SpotFeedbackMux`).
- `Pn532Reader.h`, `CombiSerial.h`, `SpotEepromStore.h`, `StatusLedFeedback.h`, and `esp32.ino` hold PN532 I2C page access and bus recovery, USB-Serial + BLE transport, EEPROM storage, status LED feedback, and top-level loop wiring.

## Spot collection flow

```mermaid
sequenceDiagram
  participant Child
  participant Spot as Spot box
  participant Wand

  Child->>Spot: Tap wand
  Spot->>Wand: Read capability container and NDEF TLV
  Spot->>Spot: Validate metadata and check spot mask
  alt Metadata missing or invalid
    Spot-->>Child: Report NOT SET UP
  else Spot already collected
    Spot-->>Child: Write nothing and report ALREADY COLLECTED
  else Valid write needed
    Spot->>Spot: Plan canonical message and check tag capacity
    Spot->>Wand: Write changed pages end to start and verify
    Wand-->>Spot: Confirm readback
    Spot-->>Child: Report SUCCESS, TRY AGAIN, or NO ROOM
  end
```

## Main website scan flow

```mermaid
sequenceDiagram
  participant Child
  participant Main as Main website
  participant Browser as Android Chrome Web NFC
  participant Wand
  participant Catalog as Hunt catalog

  Child->>Main: Open website and enable NFC
  Main->>Browser: Start scan
  Browser->>Wand: Read NDEF message
  Wand-->>Browser: Return records
  Browser-->>Main: Deliver records
  Main->>Main: Decode metadata and hunt years by type
  Main->>Catalog: Resolve matching hunt year content
  Catalog-->>Main: Return spot names, hints, and images
  Main-->>Child: Render progress and undiscovered hints
```

## Management flow

1. Open `/management/` in Chrome.
2. Use **Wand Workshop** on Android Chrome to initialise wands with Record 1 and `x-hunt:meta`, and **Repair Wand** to correct them.
3. Use **Spot Configurator** over USB on desktop Chrome or Edge, or over Bluetooth on Android Chrome or desktop Chrome or Edge, to set each spot box's hunt year and spot ID.
4. Tap an initialised wand on each box and check both the `SUCCESS` log line and the scanned result on the main website.

## Multi-year and static asset delivery

One wand can hold Record 1, `x-hunt:meta`, and multiple `x-hunt:<YYYY>` records. Readers discover hunt records by type rather than position. Vite scans four-digit year folders inside `website/public/hunts/` at build or dev-server startup, and the hunt catalog loads each year's `hunt.json` and images. See [`website/public/hunts/README.md`](../../website/public/hunts/README.md) for the content schema.

One service worker, `website/public/sw.js`, serves both apps. The build step in `website/pwa/precacheManifest.mjs` gives it a list of every page, script, stylesheet, font, icon, `hunt.json`, and image a hunt refers to. One online visit to either app stores all of them, so both apps then open offline. If any file fails to download, the install fails and is retried on a later visit.

Pages come from the network first and fall back to the stored copy after 3 seconds. A new version waits until all open tabs of the old version are closed, so an open page never loses its files.

## Failure and safety behavior

- Spot boxes and website writes enforce the validation, capacity, preservation, and verification rules in [wand-nfc-data-contract.md](wand-nfc-data-contract.md).
- An unconfigured spot box never writes to a wand. It logs `NOT CONFIGURED` until both a hunt year and a spot ID are set.
- Unsupported browsers display a Web NFC compatibility message.
