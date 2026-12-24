# Tryllespor agent router

Read the smallest canonical document that covers the task:

- Project goals, current state, and planned work: [`docs/reference/project-overview-and-current-state.md`](docs/reference/project-overview-and-current-state.md)
- Vision, wand hardware, and scanner support: [`docs/reference/vision-and-wand-hardware.md`](docs/reference/vision-and-wand-hardware.md)
- Visual language, for any change or proposal that affects how the website, management app, icons, or README images look, move, or are worded: [`docs/reference/visual-language.md`](docs/reference/visual-language.md)
- Wand wire contract: [`docs/reference/wand-nfc-data-contract.md`](docs/reference/wand-nfc-data-contract.md)
- Architecture and module ownership: [`docs/reference/system-architecture-and-data-flows.md`](docs/reference/system-architecture-and-data-flows.md)
- Build, firmware, and deployment: [`docs/operations/developer-build-and-deploy.md`](docs/operations/developer-build-and-deploy.md)
- Automated hardware tests: [`docs/operations/hardware-test-rig.md`](docs/operations/hardware-test-rig.md)
- Event operations: [`docs/operations/organiser-runbook.md`](docs/operations/organiser-runbook.md)
- Documentation maintenance: [`docs/operations/documentation-maintenance.md`](docs/operations/documentation-maintenance.md)
- Domain glossary: [`CONTEXT.md`](CONTEXT.md)
- Hard-to-reverse decisions: [`docs/adr/README.md`](docs/adr/README.md)
- Hunt content authoring: [`website/public/hunts/README.md`](website/public/hunts/README.md)
- Agent workflow rules: [`.github/instructions/`](.github/instructions/)
- Vue component conventions: [`.github/instructions/vue-components.instructions.md`](.github/instructions/vue-components.instructions.md)
- Website debugging: [`.github/instructions/dev-debugging.instructions.md`](.github/instructions/dev-debugging.instructions.md)

## Repository scope

- `website/` contains the main website and the management app.
- `arduino/esp32/` contains the spot box firmware and its native C++ tests.
- `arduino/test-helper/` contains the firmware for the test rig's second board.
- `tools/rig/` contains the hardware test runner and its scenarios.
- `docs/reference/` contains product, visual, protocol, and architecture references.
- `docs/operations/` contains build, event, and documentation guides.
- `docs/adr/` records accepted hard-to-reverse decisions.

## Non-negotiable invariants

- Keep the core loop intact. A child finds a magic spot, taps a wand at the spot box, collects the spot offline, scans the wand on the website, and views progress.
- Keep wand data as the source of truth without requiring a central server.
- Use the exact NFC external types `x-hunt:<YYYY>` and `x-hunt:meta`.
- Discover owned records by type and year. Physical record order is non-semantic.
- Keep Record 1 user-controlled and preserve it opaquely.
- Treat valid `x-hunt:meta` as a validation and write gate, not cryptographic authentication.
- Keep the main website read-only for hunt state and limited to Record 1 writes. Management owns wand setup, repair, erasing, and spot box configuration.
- Keep static hunt discovery, validation, and canonical indexes in the hunt catalog without replacing wand data as hunt-state storage.
- Target the ESP32-C3 on a LOLIN C3 Mini with a PN532 over I2C and NTAG216 glass ampoules with about 888 writable bytes.

When structure or rules change, update the canonical document and this router in the same change.
