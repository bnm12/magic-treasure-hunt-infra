---
description: "Use when debugging, previewing, or visually inspecting the website app. Use when launching dev server, using Chrome DevTools MCP, or taking screenshots."
applyTo: "website/**"
---

# Website debugging

## Dev server

- Run `npm run dev` from the repository root to start the Vite HTTPS dev server (`mkcert`).
- Check whether the dev server is already running before starting another one.
- Vite applies code changes through hot module reload without a restart. Restart it only after adding a new hunt year folder under `website/public/hunts/`.

## Browser inspection

When inspecting the running app with Chrome DevTools MCP or browser tools:

- Use DOM snapshots (`take_snapshot`) to inspect structure and accessibility labels.
- Use script evaluation (`evaluate_script` with `getComputedStyle()` or `getBoundingClientRect()`) to verify exact CSS values and element geometry.
- Use `list_console_messages` and `list_network_requests` to catch runtime errors and failed asset loads.
- Take screenshots when visual layout inspection is needed.

## Build verification

Run `npm test` and `npm run build` from the repository root after code changes to verify tests, TypeScript checks, and the production build.
