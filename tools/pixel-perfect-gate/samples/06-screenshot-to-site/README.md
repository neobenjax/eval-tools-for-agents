# Scenario 06: Site Screenshot → Matching HTML Site (`--mask` + Landmarks)

This sample demonstrates the **Screenshot → Site** workflow:
1. You have a screenshot of a site (`reference/home/desktop.png`) and an optional landmark sidecar (`reference/home/desktop.landmarks.json`).
2. Because screenshots often contain dynamic regions (live clocks, stock tickers, avatars), `pixel-gate.config.json` configures `"masks": ["#live-clock"]` so dynamic areas are masked identically on both sides.
3. Because a static screenshot has no executable behavior, functional parity is out of scope (`Gate 3` is skipped unless you add custom scenarios).

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4316

# Terminal 2: run pixel-gate in wireframe mode (checks landmark geometry <= 4px)
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4316/ --ref reference/home/desktop.png --mode wireframe --iteration 1

# Or run pixel-gate in pixel mode with the configured #live-clock mask
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1
```
