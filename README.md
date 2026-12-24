# Tryllestavsprojekt

![Tryllestavsprojekt: an offline treasure hunt for children](docs/images/readme-banner.png)

Tryllestavsprojekt is an offline treasure hunt for children. A child finds a magic spot, taps a personal NFC wand at the spot box, and later scans the wand on the website to see progress and hints. The wand holds the collected spots, so the core loop needs no central server.

![The runes around the scan circle fly together and write the child's name](docs/images/readme-scan.webp)

The website waits for a wand, greets its owner by name, and shows which spots are found and which hints are left.

![The scan circle, a wand owner's nameplate, and collected spots](docs/images/readme-screens.png)

## Quick start

From the repository root:

```bash
npm install
npm test
npm run dev
npm run build
```

`npm test` runs the website Vitest suite, the native C++ tests, and the hardware test scenarios against a simulator. Use `npm run test:website`, `npm run test:native`, or `npm run test:rig` to run one suite. See [developer-build-and-deploy.md](docs/operations/developer-build-and-deploy.md) for firmware builds, wiring, and fixture generation.

## Documentation

| Need | Document |
| --- | --- |
| Project goals, current state, and roadmap | [project-overview-and-current-state.md](docs/reference/project-overview-and-current-state.md) |
| Vision, wand hardware, and scanner support | [vision-and-wand-hardware.md](docs/reference/vision-and-wand-hardware.md) |
| Wand NFC data contract | [wand-nfc-data-contract.md](docs/reference/wand-nfc-data-contract.md) |
| System architecture and data flows | [system-architecture-and-data-flows.md](docs/reference/system-architecture-and-data-flows.md) |
| Developer build, firmware, and deploy | [developer-build-and-deploy.md](docs/operations/developer-build-and-deploy.md) |
| Automated hardware tests | [hardware-test-rig.md](docs/operations/hardware-test-rig.md) |
| Event organiser runbook | [organiser-runbook.md](docs/operations/organiser-runbook.md) |
| Documentation maintenance | [documentation-maintenance.md](docs/operations/documentation-maintenance.md) |
| Domain glossary | [CONTEXT.md](CONTEXT.md) |
| Architecture decision records | [docs/adr/README.md](docs/adr/README.md) |
| Hunt content authoring | [website/public/hunts/README.md](website/public/hunts/README.md) |
| Agent and contributor rules | [.github/instructions/](.github/instructions/) |
