# Scenario 04: Single-File HTML Prototype → WordPress Block Theme

This sample demonstrates migrating a **single-file HTML prototype** (`reference/prototype.html`) into a **WordPress Block Theme** (`output/wp-theme/`) with a rendered logged-out preview (`output/index.html`):
1. WordPress strips inline `<script>` tags inside post content for non-admin users, so interactive behavior (the FAQ accordion) is moved into an enqueued theme script (`functions.php` + `assets/faq.js`).
2. `pixel-gate` uses `--selector main` to compare the `<main>` content region against the prototype reference so theme chrome does not cause false diffs.
3. Gate 3 replays the `faq-accordion` scenario to verify interactive parity.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4314

# Terminal 2: run pixel-gate scoped to main
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4314/ --ref reference/home/desktop.png --selector main --iteration 1

# Replay the FAQ accordion parity scenario
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario faq-accordion --iteration 1
```
