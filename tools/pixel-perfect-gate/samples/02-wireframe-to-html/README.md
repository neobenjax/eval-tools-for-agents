# Scenario 02: Wireframe → Styled HTML (`--mode wireframe`)

This sample demonstrates **structural wireframe evaluation**:
1. You start with a low-fidelity grayscale wireframe (`reference/home/desktop.png`) and its landmark geometry (`reference/home/desktop.landmarks.json`).
2. Your agent builds a fully styled, color-themed HTML page (`output/index.html`) that preserves the exact landmark boxes (`header`, `nav`, `main`, `footer`) within `4` CSS px.
3. Running `pixel-gate --url http://127.0.0.1:4312/ --ref reference/home/desktop.png --mode wireframe --iteration 1` auto-discovers `reference/home/desktop.landmarks.json` and passes even though the colors and typography differ from the wireframe!

## Run Locally

```powershell
# Terminal 1: serve output/
npx --yes serve output -l 4312

# Terminal 2: run pixel-gate in wireframe mode (auto-discovers desktop.landmarks.json)
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4312/ --ref reference/home/desktop.png --mode wireframe --iteration 1
```
