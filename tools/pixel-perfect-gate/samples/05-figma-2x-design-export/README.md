# Scenario 05: Figma `@2x` Design Export → Responsive Site

This sample demonstrates the **Design File (`@2x`) → Responsive Site** workflow:
1. Your designer exports `@2x` PNG frames (`reference/home/desktop.png` at `2880x1800` and `reference/home/mobile.png` at `780x1688`) alongside design tokens (`reference/tokens.json`).
2. `pixel-gate` runs with `--dpr 2` so `2880x1800 / 2 = 1440x900` and `780x1688 / 2 = 390x844` (matching exact DPR divisibility).
3. Gate 3 replays the `newsletter-signup` scenario.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4315

# Terminal 2: run pixel-gate at @2x DPR
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --dpr 2 --iteration 1

# Replay newsletter signup scenario
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario newsletter-signup --iteration 1
```
