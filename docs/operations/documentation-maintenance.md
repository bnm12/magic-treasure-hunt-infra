# Documentation maintenance

Every fact has one canonical home. Update that document when code, contracts, or operations change, and link to it elsewhere instead of repeating it.

## Canonical homes

| Topic | Document |
| --- | --- |
| Goals, strengths, current state, and planned work | [`docs/reference/project-overview-and-current-state.md`](../reference/project-overview-and-current-state.md) |
| Vision, wand hardware, spot box platform, and scanner support | [`docs/reference/vision-and-wand-hardware.md`](../reference/vision-and-wand-hardware.md) |
| Approved look, motion, and rejected designs | [`docs/reference/visual-language.md`](../reference/visual-language.md) |
| Wand wire format, write rules, and invariants | [`docs/reference/wand-nfc-data-contract.md`](../reference/wand-nfc-data-contract.md) |
| Module ownership and runtime flows | [`docs/reference/system-architecture-and-data-flows.md`](../reference/system-architecture-and-data-flows.md) |
| Build, tests, firmware, and deployment | [`docs/operations/developer-build-and-deploy.md`](developer-build-and-deploy.md) |
| Volunteer event preparation and troubleshooting | [`docs/operations/organiser-runbook.md`](organiser-runbook.md) |
| Hunt JSON and image authoring | [`website/public/hunts/README.md`](../../website/public/hunts/README.md) |
| Domain glossary | [`CONTEXT.md`](../../CONTEXT.md) |
| Hard-to-reverse decisions | [`docs/adr/README.md`](../adr/README.md) |
| Contributor and agent rules | [`.github/instructions/`](../../.github/instructions/) |

## Update rules

- Update [wand-nfc-data-contract.md](../reference/wand-nfc-data-contract.md) before changing code that reads or writes wand data.
- Update [system-architecture-and-data-flows.md](../reference/system-architecture-and-data-flows.md) when entry points, module boundaries, or runtime flows change.
- Update [project-overview-and-current-state.md](../reference/project-overview-and-current-state.md) when planned work is built or scope changes. Never describe a planned feature as built.
- Update [visual-language.md](../reference/visual-language.md) when the owner approves or rejects a visual direction. Record the reason they gave.
- Update [organiser-runbook.md](organiser-runbook.md) whenever UI labels, volunteer workflows, or spot box messages change.
- Update [`AGENTS.md`](../../AGENTS.md) when repository paths or non-negotiable invariants change.
- Keep [`CONTEXT.md`](../../CONTEXT.md) as a glossary only.
- Add an ADR in `docs/adr/` only for a hard-to-reverse decision with real trade-offs.

## Validation

Before finishing a documentation change:

1. Check every relative link and anchor from the file that contains it.
2. Check every UI label against `website/src/locales/` and Vue components, and every spot box message against `arduino/esp32/esp32.ino`, `SpotCommandHandler.h`, and `CombiSerial.h`.
3. Check every command against `package.json`.
4. Confirm each fact lives in one canonical home and planned items stay marked as planned.
