# Scenario 01: Landing Page PNG → Plain HTML/CSS/JS

This sample demonstrates the core **PNG-to-HTML** workflow:
1. You start with a reference Landing Page image (`reference/home/desktop.png`, `1440x900`).
2. You give your AI coding agent `PROMPT.md` to build `output/index.html` with basic interactions (billing toggle + early-access modal).
3. You run `pixel-gate` in a 5-iteration loop until **Gate 1** (layout/runtime), **Gate 2** (pixelmatch), and **Gate 3** (static accessibility + interactive scenario) all pass.

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4311

# Terminal 2: run pixel-gate (Gate 1 + Gate 2 + acceptance.md mapping)
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1

# Run Gate 3 static interaction audit
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4311/ --gate3-static

# Replay the interactive scenario
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario cta-and-pricing-toggle --iteration 1
```
