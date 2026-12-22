---
description: "Use when changing Arduino firmware, wiring, or spot-writer behavior."
applyTo: "arduino/**"
---

# Spot box firmware rules

Read [wand-nfc-data-contract.md](../../docs/reference/wand-nfc-data-contract.md), [vision-and-wand-hardware.md](../../docs/reference/vision-and-wand-hardware.md), and [developer-build-and-deploy.md](../../docs/operations/developer-build-and-deploy.md) before changing firmware or wiring.

- Keep all active firmware work in `arduino/esp32/` for the ESP32-C3 / LOLIN C3 Mini target.
- Keep tag write and recovery rules in `SpotWriter` and codec logic in `WandNdefCodec`, both free of Arduino dependencies.
- Cover codec and write-recovery changes in `arduino/esp32/native/wand_codec_test.cpp` and `arduino/esp32/native/spot_writer_test.cpp`, and run `npm run test:native`.
- Keep `esp32.ino` limited to PN532 page access, configuration plumbing, and outcome reporting in `reportOutcome`.
