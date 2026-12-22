---
description: "Use when changing the website application or its static hunt content."
applyTo: "website/**"
---

# Website ownership

Read [system-architecture-and-data-flows.md](../../docs/reference/system-architecture-and-data-flows.md) and [wand-nfc-data-contract.md](../../docs/reference/wand-nfc-data-contract.md) before changing NFC, catalog, or entry-point behavior.

- Keep browser NFC lifecycle state inside `website/src/composables/nfcSession.ts`, ledger logic inside `website/src/utils/wandLedgerCodec.ts`, and Vue integration in `website/src/composables/useNfc.ts`.
- Keep static hunt asset discovery, validation, and indexes inside `website/src/utils/huntCatalog.ts`.
- Keep serial and Bluetooth framing and lifecycle inside `website/src/composables/spotTransport.ts`, with browser API details in `useSerial.ts` and `useBluetooth.ts`.
- Keep hunt content under `website/public/hunts/<YYYY>/` following [`website/public/hunts/README.md`](../../website/public/hunts/README.md).
- Keep English and Danish keys in parity across `website/src/locales/en.json` and `website/src/locales/da.json`.
