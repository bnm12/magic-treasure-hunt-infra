# Wand NFC data contract

This document is the canonical wire contract for wand NDEF data. The website and the ESP32-C3 spot box implement the same normalized ledger codec. Because Web NFC exposes normalized records and output is canonicalized, a browser write cannot guarantee byte-for-byte preservation of the original NDEF serialization.

## Record ownership

The first logical NDEF record is **Record 1**. It belongs to the wand holder and is preserved opaquely by hunt writes. Every representable field is carried through the normalized form: `recordType`, `mediaType`, `id`, `encoding`, `lang`, raw payload bytes, and nested records where the adapter exposes them. Output may use a different NDEF serialization while keeping those semantics.

Records after Record 1 are discovered by exact owned type. Owned records are NFC Forum external type records (TNF 4). Web NFC exposes the type in `recordType` with no `mediaType`:

| Exact external type | Owner | Rule |
| --- | --- | --- |
| `x-hunt:meta` | Setup and spot boxes | Validates dependent hunt writes |
| `x-hunt:<YYYY>` | Spot boxes | One canonical record per hunt year |
| Anything else | Existing record owner | Preserve as an opaque record |

Physical record order after Record 1 is non-semantic. Distinct hunt years and opaque records keep their relative order during canonical rewrites.

## Wire values

### Wand metadata

- External type: `x-hunt:meta`
- Payload layout:
  - Bytes 0 and 1: creation year as an unsigned 16-bit big-endian integer
  - Byte 2: owner-name length in UTF-8 bytes, from 0 to 127
  - Bytes 3 onward: owner name in UTF-8

The codec uses fatal UTF-8 decoding and requires the payload length to equal `3 + byte 2`. Valid metadata is a deliberate validation and write gate, not cryptographic authentication.

### Hunt records

- External type: `x-hunt:<YYYY>`, where `<YYYY>` is four ASCII decimal digits
- Payload: 8 bytes, an unsigned 64-bit big-endian spot mask
- Spot IDs: 1 to 64, mapped to bit index `spotId - 1`

The codec validates only the four-digit year syntax. Application policy owns supported and active year ranges. Metadata creation years accept any unsigned 16-bit integer.

MIME records are never owned, even when their media type is `x-hunt:<YYYY>` or `application/x-hunt:<YYYY>`. Those records and `x-hunt-invalid:<YYYY>` records are treated as unrelated opaque records and never interpreted as hunt state.

## Read behavior

Reads never mutate the wand. The codec returns valid progress together with typed diagnostics.

- Only records after Record 1 participate in metadata and hunt discovery.
- Valid hunt records for the same year are merged by bitwise OR.
- A malformed `x-hunt:<YYYY>` record is excluded from progress and reported in diagnostics.
- A missing, malformed, duplicate, or conflicting `x-hunt:meta` record is reported in diagnostics while any valid hunt progress remains readable.

## Write behavior

Spot writes require one valid `x-hunt:meta` record. Missing, malformed, duplicate, or conflicting metadata blocks the write. Spot writes never invent metadata; initialisation and repair are explicit organiser operations.

An intentional spot write canonicalizes the message:

1. Preserve Record 1 and all opaque records in normalized form.
2. Merge valid duplicate hunt records for the same year by bitwise OR.
3. Emit one canonical `x-hunt:<YYYY>` record at the first valid record's position and drop remaining valid duplicates.
4. Preserve the relative order of distinct hunt years and opaque records.
5. Append a new `x-hunt:<YYYY>` record when no valid record for that year exists.
6. Rename any exact `x-hunt:<YYYY>` record with an invalid payload to `x-hunt-invalid:<YYYY>` while keeping its fields and payload bytes. Keep valid same-year records, and create a new valid record only when no valid same-year record exists.

Spot IDs outside 1 to 64 fail with an explicit typed error. A supplied capacity limit is checked against the codec's deterministic normalized size estimate before calling the adapter. Readback equivalence is semantic after normalization, not exact serialized-byte equality.

Record 1 writes do not modify hunt state and do not require metadata.

### Organiser writes

The management app reads the wand before every write.

- **Initialise.** A wand with any owned record after Record 1 is in use: only its metadata is replaced, and a valid creation year is kept. Any other tag gets a new Record 1 link and metadata. When the tag was read as blank, the write is refused if the tag is no longer blank.
- **Repair.** Replaces the metadata and all owned hunt records with the contents the organiser confirmed. Damaged and duplicate owned records are dropped. Record 1 and opaque records are kept. A blank tag gets a new Record 1 link.
- **Erase.** Replaces the whole message with one empty record, after a separate confirmation.

Repair and erase are refused unless the wand still holds what was read.

### Spot box writes

A child can lift a wand at any moment, so `arduino/esp32/SpotWriter.cpp` writes as little as possible:

1. If the spot is already collected, write nothing. Duplicate records wait for the next write that is actually needed.
2. Check the complete resulting image against the capacity reported by the tag before writing any page.
3. Write only pages that change, from the end of the message to its start, so the TLV length field changes last. Stop at the first refused page.
4. Read the written area back and compare every byte before reporting success.
5. If a write was not confirmed, finish it when the same wand is tapped on the same spot box again. The box forgets the pending write after a power cut or after starting a write to another wand.

Every tap ends in one of five outcomes: `collected`, `already collected`, `try again`, `not set up`, or `no room`.

## Implementation and shared fixtures

The website uses `website/src/utils/wandLedgerCodec.ts` behind `website/src/composables/nfcSession.ts` and `useNfc.ts`. The ESP32-C3 firmware uses the portable C++ codec in `arduino/esp32/WandNdefCodec.*` and `arduino/esp32/SpotWriter.*`.

Both implementations share test cases generated from [`website/src/utils/test-fixtures/wand-ledger-codec.json`](../../website/src/utils/test-fixtures/wand-ledger-codec.json). See [developer-build-and-deploy.md](../operations/developer-build-and-deploy.md) for fixture regeneration and test commands, and [vision-and-wand-hardware.md](vision-and-wand-hardware.md) for tag capacity targets.

## Invariants

1. Record 1 belongs to the wand holder and is never interpreted as hunt state.
2. Exact owned external types are `x-hunt:<YYYY>` and `x-hunt:meta`.
3. At most one canonical hunt record exists per year after a rewrite.
4. Hunt payloads are 8 bytes.
5. Spot IDs are 1 to 64.
6. One valid `x-hunt:meta` record is required before dependent spot writes.
7. Reads never repair or mutate a wand.
8. The core loop requires no central server.
