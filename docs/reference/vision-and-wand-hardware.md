# Vision and wand hardware

## Purpose

Tryllestavsprojekt turns a physical treasure hunt into a tangible experience where a child owns their progress. The wand holds collected spots across multiple hunt years and works as a general-purpose NFC object outside the event.

## User outcomes

1. Children explore physical locations with a wand instead of staring at a phone.
2. Progress stays with the child on the wand, with no accounts or cloud sync.
3. The website shows collected spots, hints for undiscovered spots, and past hunt years.
4. One wand carries multiple hunt years independently.
5. Record 1 stays free for personal NFC actions such as links, notes, contacts, or map pins.

## Design principles

### Offline collection

The find, tap, and collect loop runs without WiFi, accounts, or a central server. Network access is needed only to load the website and static hunt files on the first visit.

### Reliability before spectacle

Preserving existing wand data takes priority over forcing a risky write. Spot boxes check capacity before writing, refuse unsafe or uninitialised tags, verify every written byte, and recover from an interrupted tap instead of failing silently.

### Record 1 stays free

Hunt writes never consume or overwrite the wand holder's Record 1 action.

### Open tinkering is intentional

Anyone with physical access can inspect or reprogram a wand. Wand metadata acts as a deliberate write gate, not cryptographic anti-cheat protection. See [ADR 0002](../adr/0002-metadata-validation-write-gate.md).

## Wand form and tag target

The target wand is a hand-turned wooden wand with a passive NTAG216 glass ampoule sealed in the tip. NTAG216 provides about 888 bytes of writable user memory. Other NDEF-capable tags work only when their capacity and RF coupling support the same data contract. Tip geometry, antenna alignment, and ferrite backing are hardware reliability factors to validate with physical wands.

## Spot box hardware

The supported spot box platform is a LOLIN C3 Mini (ESP32-C3) connected to a PN532 NFC reader over I2C, with USB and Bluetooth configuration support for the management app. See [ADR 0004](../adr/0004-current-spot-writer-platform.md) and [developer-build-and-deploy.md](../operations/developer-build-and-deploy.md) for wiring and firmware builds.

The older Wemos D1 Mini (ESP8266) paths in `arduino/NFC_Basic/` and `arduino/RC522_Basic/` are retired and unsupported. Their historical source remains in Git history only. See [ADR 0006](../adr/0006-retire-legacy-esp8266-spot-writers.md).

## Scanner support

Chrome on Android is the supported Web NFC scanner. iPhones and desktop browsers cannot scan hunt progress through Web NFC, though they may open a URL stored in Record 1. At events, organisers provide a shared Android scanning station for participants without an Android phone. A native app shim for iPhones that emulates Web NFC is a possible future addition.

## Non-goals

- Storing hunt progress in a cloud database.
- Requiring user accounts or online login.
- Providing cryptographic anti-cheat guarantees.
- Replacing the physical hunt with a screen-only game.

See [wand-nfc-data-contract.md](wand-nfc-data-contract.md) for the exact wire format and [system-architecture-and-data-flows.md](system-architecture-and-data-flows.md) for module ownership.
