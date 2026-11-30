# Scenario 07: Live URL Clone (Design + Functional Parity)

This sample demonstrates the **Live URL → Cloned Site** workflow:
1. `reference/live-source.html` represents the target live URL (kept local here so the sample runs deterministically offline).
2. `reference/prepare.json` documents the pre-capture normalization steps (dismissing `#cookie-banner` and scrolling to trigger lazy content) used to freeze `reference/home/desktop.png`.
3. `pixel-gate.config.json` masks `#promo-ticker` (dynamic banner) and verifies both visual parity and functional parity (`search-and-checkout` scenario + `acceptance.md`).

> [!NOTE]
> When cloning a real external URL, ensure you own or have explicit permission to copy the site and its assets.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4317

# Terminal 2: run pixel-gate (visual + acceptance.md)
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1

# Replay the search-and-checkout parity scenario
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario search-and-checkout --iteration 1
```
