# Scenario 03: Single-File HTML Prototype → Installable PWA

This sample demonstrates converting a **single-file HTML prototype** (`reference/prototype.html`) into an **installable Progressive Web App** (`output/`):
1. `reference/prototype.html` is a standalone single-file task tracker with inline CSS & JS.
2. `output/` upgrades it into a PWA with `manifest.json`, `sw.js` (offline cache), `icons/icon.svg`, and responsive desktop (`1280x800`) + mobile (`390x844`) layouts.
3. `pixel-gate` verifies both viewports, runs Gate 3 static checks, and replays the `task-add-and-filter` scenario.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4313

# Terminal 2: run pixel-gate (desktop + mobile + acceptance.md)
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1

# Run Gate 3 static + scenario replay
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4313/ --gate3-static
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario task-add-and-filter --iteration 1
```
