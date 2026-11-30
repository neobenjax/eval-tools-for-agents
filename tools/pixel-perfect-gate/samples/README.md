# `pixel-gate` Samples & Workflow Guide

This directory contains **7 complete, self-contained sample projects** demonstrating every front-end development workflow supported by `pixel-gate` (`tools/pixel-perfect-gate`).

Each sample folder includes:
- `README.md` — Workflow overview, exact `pixel-gate` CLI commands, and expected JSON report behavior.
- `PROMPT.md` — Copy-pasteable prompt you can give an AI coding agent (Antigravity, Cursor, Claude Code, etc.) to build or migrate the UI and run the 5-iteration `pixel-gate` repair loop.
- `pixel-gate.config.json` — Ready-to-run project configuration (plus `scenarios.json` and `acceptance.md` where Gate 3 applies).
- `reference/` — The reference assets (PNGs, `@2x` exports, wireframes + `.landmarks.json`, single-file HTML prototypes, design tokens, or frozen live-site snapshot).
- `output/` — A zero-dependency, pixel-perfect implementation that passes `pixel-gate`.

---

## Scenario Matrix

| # | Folder | Reference → Output | Mode / Flags | Gates Demonstrated |
| --- | --- | --- | --- | --- |
| 01 | [`01-landing-page-png-to-html`](./01-landing-page-png-to-html/) | Landing Page PNG → Plain HTML/CSS/JS with interactions | `--mode pixel`, `--gate3-static`, `--scenario` | Gate 1 (layout/runtime), Gate 2 (pixelmatch), Gate 3 (static + interactive scenario + `acceptance.md` 1:1 mapping) |
| 02 | [`02-wireframe-to-html`](./02-wireframe-to-html/) | Wireframe PNG + `.landmarks.json` → Styled HTML | `--mode wireframe`, `--ref-landmarks` | Gate 1, Gate 2 (wireframe `<= 4` CSS px landmark box tolerance, color-change safe) |
| 03 | [`03-html-prototype-to-pwa`](./03-html-prototype-to-pwa/) | Single-file HTML prototype → Installable PWA (`manifest.json` + `sw.js`) | Multi-viewport (`desktop`, `mobile`), `pixel` | Gate 1, Gate 2 (multi-viewport), Gate 3 (`acceptance.md` + interactive scenarios) |
| 04 | [`04-html-prototype-to-wordpress`](./04-html-prototype-to-wordpress/) | Single-file HTML prototype → WordPress block theme (`wp-theme/`) + preview | `--selector main`, `pixel` | Gate 1, Gate 2 (region-scoped comparison), Gate 3 (interactive parity scenarios) |
| 05 | [`05-figma-2x-design-export`](./05-figma-2x-design-export/) | Figma `@2x` PNGs + `tokens.json` → Responsive site | `--dpr 2`, multi-viewport | Gate 1, Gate 2 (`@2x` DPR scaling across `desktop` & `mobile`), Gate 3 |
| 06 | [`06-screenshot-to-site`](./06-screenshot-to-site/) | Foreign site screenshot + `.landmarks.json` → Masked HTML site | `--mask`, `--mode wireframe` / `pixel` | Gate 1, Gate 2 (dynamic region masking with `--mask`) |
| 07 | [`07-live-url-clone`](./07-live-url-clone/) | Frozen live URL (`live-source.html` + `prepare.json`) → Cloned site | `--mask`, `--scenario`, `pixel` | Gate 1, Gate 2 (masked dynamic timestamp/banner), Gate 3 (functional parity scenario) |

---

## Quick Start: Verify All 7 Samples

From the repository root (after `npm ci`), run:

```powershell
node tools/pixel-perfect-gate/samples/verify-samples.mjs
```

This script starts a local static HTTP server, runs `pixel-gate` against every sample (including `--config`, `--mode wireframe`, `--dpr 2`, `--mask`, `--selector`, `--gate3-static`, and `--scenario`), and prints a summary table.

## Running a Single Sample Manually

Example for **Scenario 01** (from `tools/pixel-perfect-gate/samples/01-landing-page-png-to-html`):

```powershell
# 1. Serve the output/ folder on port 4173 (in a separate terminal)
npx --yes serve output -l 4173

# 2. Run pixel-gate with the sample config (Gate 1 + Gate 2 + Acceptance)
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --iteration 1

# 3. Run Gate 3 static interaction audit + scenario replay
node ../../bin/pixel-gate.mjs --url http://127.0.0.1:4173 --gate3-static
node ../../bin/pixel-gate.mjs --config pixel-gate.config.json --scenario cta-and-pricing-toggle --iteration 1
```
