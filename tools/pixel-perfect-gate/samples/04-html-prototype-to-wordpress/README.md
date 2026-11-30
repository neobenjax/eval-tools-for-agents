# Scenario 04: Single-File HTML Prototype → WordPress Block Theme

This sample demonstrates migrating a **single-file HTML prototype** (`reference/prototype.html`) into a **WordPress Block Theme** (`output/wp-theme/`) with a rendered logged-out preview (`output/index.html`):
1. WordPress strips inline `<script>` tags inside post content for non-admin users, so interactive behavior (the FAQ accordion) is moved into an enqueued theme script (`functions.php` + `assets/faq.js`).
2. `pixel-gate` uses `"selector": "main"` on `routes[0]` in `pixel-gate.config.json` to compare the `<main>` content region against the prototype reference so theme chrome does not cause false diffs.
3. Gate 3 replays the `faq-accordion` scenario to verify interactive parity.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4314

# Terminal 2: run pixel-gate (routes[0].selector="main" + scenarios.json)
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1

# Optional: replay the FAQ accordion scenario in isolation
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario faq-accordion --iteration 1
```
