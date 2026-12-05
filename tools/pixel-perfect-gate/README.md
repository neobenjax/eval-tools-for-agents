# `pixel-perfect-gate` (`pixel-gate`)

Deterministic visual, layout, and interaction evaluation gate for AI coding agents. Install it once on your machine, point it at any web project, and let your agent loop up to **5 iterations** on a single versioned JSON report until every gate passes.

---

## Table of Contents

1. [How It Works](#1-how-it-works)
2. [One-Time Machine Installation](#2-one-time-machine-installation)
3. [Target Project Setup](#3-target-project-setup)
4. [CLI Reference](#4-cli-reference)
5. [Section 6 JSON Report & Finding ID Branching](#5-section-6-json-report--finding-id-branching)
6. [Agent Looping Protocol (5-Iteration Cap)](#6-agent-looping-protocol-5-iteration-cap)
7. [Ready-to-Copy User Prompt Templates](#7-ready-to-copy-user-prompt-templates)
8. [Determinism, Fonts & OS Policy](#8-determinism-fonts--os-policy)
9. [Multi-Source References, Target Adapters & Audit Loop (Milestone 2b)](#9-multi-source-references-target-adapters--audit-loop-milestone-2b)
10. [GitHub Actions Job Summary](#10-github-actions-job-summary)

---

## 1. How It Works

`pixel-gate` launches a **single pinned Chromium instance** (`playwright` `1.65.1`) per run, freezes animations/transitions/caret blink, waits for `document.fonts.ready`, enforces a fail-closed network allowlist, and evaluates three deterministic gates:

| Gate | Module | What It Checks |
| --- | --- | --- |
| **Gate 1: Layout & Runtime** | `src/layout-audit.mjs` | Horizontal overflow (`scrollWidth > clientWidth` or element right edge past viewport), clipped text, overlapping siblings (static/relative siblings, excluding SVG children except `<foreignObject>`; wrapped `display: inline` text is compared per line fragment and tolerates line-height contact only between those fragments, while `inline-block`, `inline-flex`, `<svg>` and `<img>` boxes always use the normal overlap rule; opt-out via `data-allow-overlap`), broken images (eagerly loads `loading="lazy"` images without scrolling, waits up to 5 s, and flags `naturalWidth === 0` or still-incomplete images), `console.error` / `pageerror`, HTTP status `>= 400`, and failed allowlisted network requests. |
| **Gate 2: Visual Diff / Wireframe** | `src/visual-diff.mjs` | **Pixel mode (default):** `pixelmatch` comparison against a committed reference PNG with `@2x` DPR support, selector cropping, dynamic-element masking, 8 px-gap diff clustering (up to 20 regions + `regionCount`), and a 3-panel `Reference \| Actual \| Diff` composite (`composite-diff.png`).<br>**Wireframe mode (`--mode wireframe`):** Skips `pixelmatch` and compares semantic landmark bounding boxes (`header,nav,main,footer` or `--landmarks`) against a `.landmarks.json` sidecar within `<= 4` CSS px tolerance, writing a 2-panel `Reference \| Actual` composite. |
| **Gate 3: Interaction & Scenarios** | `src/interaction-audit.mjs`, `src/scenario-runner.mjs`, `src/intake.mjs` | **Spec intake:** Validates 1:1 mapping between `acceptance.md` (`## <scenario-id>`) headings and `scenarios.json`.<br>**Static audit (`--gate3-static`):** Flags `no-accessible-name`, `dead-href` (`""` or `"#"`), `covered-target` (center-point `document.elementFromPoint` hit-test), and `no-label` on form controls.<br>**Scenario runner (`--scenario <id>`):** Replays ordered steps (`goto`, `click`, `fill`, `toggle`, `wait`), stops on the first failure, and saves a failure screenshot under `.visual-eval/`. |
| **Optional Vision Pass** | `bin/pixel-gate.mjs` | Off by default (`vision.enabled: false`). When enabled and `--vision-verdict <file>` is supplied (`{ "passed": boolean, "text": string }`), emits `gate2.vision-verdict` as `info` (advisory) or `fail` (only when `vision.blocking: true`). |

Every exit (except `--help` and `--version`) writes **exactly one JSON object** (`schemaVersion: 1`) to stdout and appends a telemetry record to `.visual-eval/telemetry.jsonl`.

`pixel-gate` **never** modifies the target project's `package.json` or installs itself as a dependency. All generated artifacts stay inside `.visual-eval/` in the target project.

---

## 2. One-Time Machine Installation

From the root of `eval-tools-for-agents`:

```powershell
# 1. Install workspace dependencies
npm install

# 2. Install global pixel-gate CLI, pinned Playwright 1.65.1 Chromium, and agent skills
node tools/pixel-perfect-gate/scripts/install.mjs
```

### What `install.mjs` does

- Creates `pixel-gate` (and `pixel-gate.cmd` on Windows) in `~/.local/bin` (override with `--bin-dir <dir>`).
- Installs the Chromium build for pinned `playwright@1.65.1` (skip with `--skip-chromium` if already installed).
- Links `tools/pixel-perfect-gate/skills/pixel-perfect-gate` (via directory junctions on Windows, symlinks on Unix) into:
  - **Antigravity Desktop:** `~/.gemini/config/skills/pixel-perfect-gate`
  - **Antigravity CLI:** `~/.gemini/antigravity-cli/skills/pixel-perfect-gate`
  - **Cursor:** `~/.cursor/skills/pixel-perfect-gate`
  - **Claude Code (optional, `--claude-code`):** `~/.claude/skills/pixel-perfect-gate`. Claude Code loads personal skills from this folder and follows the link. The default install does not touch `~/.claude`.

### Installer flags & verification

```powershell
# Preview actions without modifying disk
node tools/pixel-perfect-gate/scripts/install.mjs --dry-run

# Verify global CLI is on PATH (ensure ~/.local/bin is in your PATH)
pixel-gate --help

# Optional: run cross-harness skill & JSON smoke checks
node tools/pixel-perfect-gate/scripts/harness-smoke.mjs --harness all

# Optional: also link the skill for Claude Code, then check that link
# (`--harness all` stays the three required v1 harnesses; name claude-code explicitly)
node tools/pixel-perfect-gate/scripts/install.mjs --claude-code
node tools/pixel-perfect-gate/scripts/harness-smoke.mjs --harness claude-code
```

Start a new Claude Code session after installing. The skill is then available as `/pixel-perfect-gate`, and Claude also picks it up from its `description` when you ask for a visual check.

---

## 3. Target Project Setup

In the web project your agent is building (a **separate** repo from `eval-tools-for-agents`), add the following files:

### 3.1 `pixel-gate.config.json`

Place at the target project root (or pass `--config <file>`):

```json
{
  "baseUrl": "http://127.0.0.1:3000",
  "viewports": [
    { "name": "desktop", "width": 1440, "height": 900 },
    { "name": "mobile", "width": 390, "height": 844 }
  ],
  "dpr": 1,
  "maxDiff": 0.5,
  "threshold": 0.1,
  "masks": [".live-clock", "[data-dynamic]"],
  "routes": [
    { "id": "home", "path": "/", "referenceRequired": true },
    { "id": "about", "path": "/about", "masks": [".team-random"], "referenceRequired": true }
  ],
  "references": "references",
  "acceptance": "acceptance.md",
  "scenarios": "scenarios.json",
  "allowNetwork": ["http://127.0.0.1:3000"],
  "vision": {
    "enabled": false,
    "blocking": false
  }
}
```

| Field | Required | Default | Description |
| --- | --- | --- | --- |
| `baseUrl` | Yes | — | Base URL of the running dev/preview server. |
| `viewports` | Yes | — | Non-empty array of `{ name, width, height }` in CSS pixels. |
| `routes` | Yes | — | Array of `{ id, path, masks?, referenceRequired? }`. `referenceRequired` defaults to `true`. |
| `dpr` | No | `1` | Positive integer device scale factor (use `2` for `@2x` exports). |
| `maxDiff` | No | `0.5` | Max allowed pixel mismatch percentage before failing Gate 2. |
| `threshold` | No | `0.1` | `pixelmatch` per-pixel color sensitivity (`0`–`1`). |
| `masks` | No | `[]` | Global CSS selectors painted out on both reference and actual before diffing. Route-level `masks` override this array. |
| `references` | No | `"references"` | Repo-relative directory holding `<route-id>/<viewport-name>.png`. |
| `acceptance` | No | — | Path to markdown acceptance file checked 1:1 against `scenarios`. |
| `scenarios` | No | — | Path to JSON file with `{ "scenarios": [...] }`. |
| `allowNetwork` | No | `[origin(baseUrl)]` | Origins permitted by the fail-closed network policy. Requests to other origins are aborted. |
| `vision` | No | `{ "enabled": false, "blocking": false }` | Enables `--vision-verdict <file>` ingestion. |
| `stepSummary` | No | `true` | Set to `false` to disable appending a GitHub Actions job summary when `GITHUB_STEP_SUMMARY` is set. |

### 3.2 Reference PNGs

Store one committed PNG per `<route-id>` and `<viewport-name>`:

```text
references/
  home/
    desktop.png          # 1440x900 (or 2880x1800 with dpr: 2)
    mobile.png           # 390x844
  about/
    desktop.png
    mobile.png
```

- Reference pixel width and height **must** be evenly divisible by `dpr`.
- For `--mode wireframe`, landmarks sidecars (`<name>.landmarks.json` auto-discovered or `--ref-landmarks <path>`) are honored in single-URL `--url` + `--ref` runs (see [Template B](#template-b-wireframe-first-layout-pass)) and in Milestone 2b captured bundles (`.visual-eval/references/<route>/<viewport>/.landmarks.json`). Config-driven `--config --mode wireframe` runs against `references/<route>/<viewport>.png` do not load an adjacent `.landmarks.json` sidecar. Each sidecar entry uses `{ "selector", "index", "x", "y", "width", "height" }`.

### 3.3 `acceptance.md` and `scenarios.json`

Every level-2 heading (`## `) in `acceptance.md` must match a scenario `id` in `scenarios.json` (`## <id>` or `## <id>: Title`):

**`acceptance.md`**
```markdown
## open-modal: Opening the details modal
- Clicking "View Details" opens `#details-modal` and focuses the close button.

## submit-contact: Contact form submission
- Filling name and email and clicking Submit displays `#form-success`.
```

**`scenarios.json`**
```json
{
  "scenarios": [
    {
      "id": "open-modal",
      "steps": [
        { "action": "goto", "url": "/" },
        { "action": "click", "selector": "#open-details-btn" },
        { "action": "wait", "selector": "#details-modal", "state": "visible", "timeoutMs": 3000 }
      ]
    },
    {
      "id": "submit-contact",
      "steps": [
        { "action": "goto", "url": "/about" },
        { "action": "fill", "selector": "#name", "value": "Ada Lovelace" },
        { "action": "fill", "selector": "#email", "value": "ada@example.com" },
        { "action": "toggle", "selector": "#agree-terms" },
        { "action": "click", "selector": "#submit-btn" },
        { "action": "wait", "selector": "#form-success", "state": "visible" }
      ]
    }
  ]
}
```

Supported scenario actions: `goto` (`url` relative to `baseUrl`), `click` (`selector`), `fill` (`selector`, `value`), `toggle` (`selector`), `wait` (`selector` + optional `state`, or `ms`). Any step may specify `timeoutMs` (CLI effective default `20000` via `--timeout`).

---

## 4. CLI Reference

```powershell
# Config-driven full route x viewport + acceptance intake run
pixel-gate --config pixel-gate.config.json --iteration 1

# Replay a single Gate 3 scenario from config.scenarios
pixel-gate --config pixel-gate.config.json --scenario open-modal --iteration 1

# Run Gate 3 static interaction audit on a URL
pixel-gate --url http://127.0.0.1:3000 --gate3-static --iteration 1

# Single-URL pixel comparison without a config file
pixel-gate --url http://127.0.0.1:3000 --ref ./references/home/desktop.png --dpr 1 --max-diff 0.5 --iteration 1

# Single-URL Gate 1 layout-only audit (omit --ref)
pixel-gate --url http://127.0.0.1:3000 --viewport 1440x900 --iteration 1

# Wireframe landmark check
pixel-gate --url http://127.0.0.1:3000 --ref ./wireframe.png --ref-landmarks ./wireframe.landmarks.json --mode wireframe --iteration 1
```

Key flags:
- `--config <file>`: Config path (defaults to `pixel-gate.config.json` in cwd when `--url` is omitted).
- `--url <url>`, `--ref <path>`, `--viewport <WxH>`, `--selector <css>`, `--mask <selectors>`, `--full-page`: Single-URL overrides.
- `--mode <pixel|wireframe>`: Comparison mode (default `pixel`).
- `--landmarks <selectors>`, `--ref-landmarks <path>`: Landmark selectors (default `header,nav,main,footer`) and expected boxes JSON for wireframe mode.
- `--gate3-static`, `--scenario <id>`: Gate 3 static audit or named scenario replay.
- `--vision-verdict <file>`: Attach vision verdict JSON when `vision.enabled` is `true`.
- `--out <dir>`: Output directory inside `.visual-eval/` (default `.visual-eval`).
- `--iteration <1..5>`: Current agent loop iteration (validated `1`–`5`).
- `--model <name>`, `--harness <name>`: Optional telemetry tags (`antigravity`, `cursor`, `cli`).
- `--no-step-summary`: Do not append the GitHub Actions job summary (`GITHUB_STEP_SUMMARY`).

---

## 5. Section 6 JSON Report & Finding ID Branching

`pixel-gate` exits `0` when `passed: true` and `1` otherwise. Always parse stdout as JSON (`schemaVersion: 1`):

```json
{
  "schemaVersion": 1,
  "passed": false,
  "exitCode": 1,
  "iteration": 1,
  "durationMs": 1240,
  "error": null,
  "findings": [
    {
      "id": "gate1.overflow.nav.main-nav",
      "gate": "gate1",
      "severity": "fail",
      "selector": "nav.main-nav",
      "box": { "x": 0, "y": 0, "width": 1520, "height": 64 },
      "text": "Element nav.main-nav overflows viewport right edge (1520px > 1440px)."
    }
  ],
  "gates": {
    "gate1": { "passed": false },
    "gate2": { "passed": true, "skipped": false, "mismatchPct": 0.12, "checks": [] },
    "gate3": { "passed": true, "skipped": true, "reason": "Gate 3 was not requested" }
  },
  "artifacts": {
    "actual": ".visual-eval/home-desktop/actual.png",
    "diff": ".visual-eval/home-desktop/diff.png",
    "composite": ".visual-eval/home-desktop/composite-diff.png",
    "reference": "references/home/desktop.png",
    "telemetry": ".visual-eval/telemetry.jsonl"
  },
  "telemetry": ".visual-eval/telemetry.jsonl",
  "loop": {
    "runId": "home-desktop",
    "iteration": 1,
    "maxIterations": 5,
    "best": { "iteration": 1, "failCount": 1, "mismatchPct": 0.12 },
    "delta": { "mismatchPct": null, "newFailIds": ["gate1.overflow.nav.main-nav"], "resolvedFailIds": [] },
    "stopReason": null,
    "continue": true,
    "advisory": null
  }
}
```

> Pass a stable `--run-id <id>` across iterations so `loop.best` and `loop.delta` accumulate across runs (see [Section 9](#9-multi-source-references-target-adapters--audit-loop-milestone-2b)).

### How Agents Should Branch on `findings[].id`

| Finding ID Prefix | Cause | Agent Fix Action |
| --- | --- | --- |
| `gate1.overflow.<slug>` | Horizontal overflow past viewport width | Fix CSS width, flex/grid wrapping, or `overflow-x` on `selector` (`box` shows exact bounds). |
| `gate1.clipped-text.<slug>` | Text clipped by an `overflow: hidden`/`clip` box or clipping ancestor (skips visually hidden `sr-only` boxes) | Increase container size, allow wrapping, or fix fixed height/line-clamp. |
| `gate1.overlap.<slug>` | Sibling elements overlap unintentionally | Fix positioning/margins/grid placement (or add `data-allow-overlap` only if intentional). |
| `gate1.broken-image.<slug>` | `<img>` failed to load/decode (`naturalWidth === 0`) or did not finish loading within the 5 s bound (lazy images are eagerly loaded before checking) | Fix asset path, ensure local server serves the file, or add missing image. |
| `gate1.console-error.<n>` | Runtime `console.error` or uncaught `pageerror` | Fix the JS runtime error described in `text`. |
| `gate1.network-error.<n>` | HTTP `>= 400` or `requestfailed` on an allowlisted request | Fix the failing route or asset URL (`text` shows status and URL). Note: disallowed external origins are aborted by `allowNetwork` and filtered out here, so blocked third-party assets show up as broken images or visual diffs instead. |
| `gate2.missing-reference.<route>.<vp>` | Missing PNG at `<references>/<route>/<vp>.png` | Add the committed reference PNG (never fabricate a reference from the broken page) or set `referenceRequired: false`. |
| `gate2.dimension-mismatch` | Actual size differs from reference, or ref not divisible by `dpr` | Match CSS/viewport dimensions and ensure ref dimensions are divisible by `--dpr`. |
| `gate2.region.<n>` | Clustered pixel diff above `maxDiff` | Inspect `artifacts.composite` (`Reference \| Actual \| Diff`) and fix layout/spacing/typography/colors inside `box`. |
| `gate2.landmark.<slug>` | Wireframe landmark missing or shifted `> 4` CSS px | Align landmark box (`x`, `y`, `width`, `height`) within 4 px of `.landmarks.json`. |
| `gate2.landmark.invalid-sidecar` | Empty or invalid `.landmarks.json` | Fix JSON array in the landmarks sidecar file. |
| `gate2.vision-verdict` | Optional vision verdict (`info` or `fail` if `blocking: true`) | Review `text` if `severity === "fail"`. |
| `gate3.unmapped-acceptance.<slug>` | Heading in `acceptance.md` has no matching scenario | Add matching `id` in `scenarios.json` or align `## <id>` heading. |
| `gate3.unmapped-scenario.<id>` | Scenario in `scenarios.json` has no `## <id>` heading | Add `## <id>` section in `acceptance.md`. |
| `gate3.no-accessible-name.<slug>` | Button/link lacks text, `aria-label`, `aria-labelledby`, `title`, or `img[alt]` | Add accessible text or `aria-label` to `selector`. |
| `gate3.dead-href.<slug>` | Visible `<a href="">` or `<a href="#">` | Replace with a real route or `#section-id`, or use `<button>` for actions. |
| `gate3.covered-target.<slug>` | Clickable element's center is covered by another element | Fix z-index/overlay positioning (or set `pointer-events: none` on decorative overlays). |
| `gate3.no-label.<slug>` | Visible `<input>`, `<select>`, or `<textarea>` lacks a label | Add `<label for>`, wrapping `<label>`, `aria-label`, or `aria-labelledby` (`placeholder` is not enough). |
| `gate3.scenario.<id>.<step>` | Scenario step failed | Inspect `screenshot`, `action`, `selector`, and `text`; fix UI or selector and re-run. |

---

## 6. Agent Looping Protocol (5-Iteration Cap)

Agents using the installed `pixel-perfect-gate` skill (`tools/pixel-perfect-gate/skills/pixel-perfect-gate/SKILL.md`) follow this exact loop:

1. **Start the target app server** (e.g., `npm run dev` or static server) so `baseUrl` is reachable.
2. **Run Iteration 1:**
   - Config run (evaluates routes × viewports, `acceptance.md` mapping, and all scenarios in `scenarios.json`): `pixel-gate --config pixel-gate.config.json --run-id <id> --iteration 1`
   - Static Gate 3 check: `pixel-gate --url <baseUrl> --gate3-static --iteration 1`
   - Optional single-scenario replay (when targeting one scenario): `pixel-gate --config pixel-gate.config.json --scenario <id> --iteration 1`
3. **Evaluate the JSON report:**
   - If `passed === true` (`exitCode === 0`) across all required checks and scenarios, **exit the loop** and proceed to Step 5.
   - If `error !== null`, fix the configuration/server/reference issue before continuing.
   - Otherwise, inspect `findings[]` and `artifacts.composite` (plus any scenario failure screenshots), repair the UI/CSS/DOM/JS defects in the target app, and increment `--iteration` (`2`, `3`, `4`, `5`).
4. **Enforce the Hard Cap of 5 Iterations:**
   - **Never exceed `--iteration 5`.**
   - If `passed` is still `false` after iteration 5, **stop looping immediately** and report the remaining `findings[]` and artifact paths to the user.
5. **Export Playwright Regression Coverage:**
   - Once all gates pass, generate a Playwright `.spec.ts` test file in the target repo that replays the flows from `scenarios.json` for CI regression coverage.
6. **Optional `chrome-devtools-mcp` Inspection:**
   - If `chrome-devtools-mcp` is available in your host harness (Antigravity Desktop, Antigravity CLI, Cursor), you may use it as a live DOM/CSS inspection aid while debugging findings. It is strictly an inspection aid and **cannot** override `passed`, `findings`, or `exitCode`.

---

## 7. Ready-to-Copy User Prompt Templates

Copy and adapt these prompts when instructing your agent to build or fix a website using `pixel-perfect-gate`:

### Template A: Build a Page from Reference PNGs & Acceptance Criteria (Full Loop)

> Build the UI for `<route/feature>` in this project to match the reference PNGs in `references/` and satisfy `acceptance.md` + `scenarios.json`.
>
> Use the `pixel-perfect-gate` skill and the global `pixel-gate` CLI to verify your work:
> 1. Start the dev server at `<baseUrl>` and run `pixel-gate --config pixel-gate.config.json --run-id <route> --iteration 1` (this checks routes × viewports, `acceptance.md`, and `scenarios.json`).
> 2. Also run `pixel-gate --url <baseUrl> --gate3-static --iteration 1` (and use `--scenario <id>` if you need to re-run a single scenario in isolation).
> 3. Parse the Section 6 JSON output (`passed`, `findings[].id`, `artifacts.composite`) and fix every finding.
> 4. Loop up to a hard maximum of **5 iterations** (`--iteration 1` through `--iteration 5`). Stop immediately if `passed` is `true`, or stop at iteration 5 and report any remaining `findings` to me.
> 5. Once all gates pass, export a Playwright `.spec.ts` test replaying `scenarios.json`.

### Template B: Wireframe-First Layout Pass

> Build the page layout matching `./wireframe.png` and `./wireframe.landmarks.json`.
> Run `pixel-gate --url <baseUrl> --ref ./wireframe.png --ref-landmarks ./wireframe.landmarks.json --mode wireframe --iteration 1` and loop (max 5 iterations) until `passed: true` and all landmarks are within the 4 px tolerance.

### Template C: Fix Existing Site Defects (Gate 1 + Gate 3 Static Audit)

> Audit `<baseUrl>` for layout, runtime, and accessibility/interaction issues using `pixel-gate --url <baseUrl> --gate3-static --iteration 1`.
> Fix all `gate1.*` and `gate3.*` findings (overflow, clipped text, overlaps, broken images, console/network errors, missing labels/accessible names, dead links, covered targets) and re-run up to 5 iterations until `passed: true`.

---

## 8. Determinism, Fonts & OS Policy

- **Fonts:** System fallback fonts (`system-ui`, `sans-serif`, `Arial`) render differently across OSes. Commit webfont files in your project and load them via `@font-face` (waiting on `document.fonts.ready` is built in), or mask dynamic text regions with `masks` / `--mask`.
- **Network:** Requests outside `baseUrl` (and `allowNetwork`) are aborted automatically so external CDNs or analytics cannot flake pixel results.
- **OS Policy (`SPEC.md` §5):**
  - **Windows (`windows-latest`):** Primary dev platform. Global install, `--help`, Gate 1, Gate 3 static audit, scenario runner, and Section 6 JSON schema all run and pass on Windows. Pixel `mismatchPct` is reported without blocking local Windows development.
  - **Linux (`ubuntu-latest`):** Strict pixel merge bar using pinned Playwright `1.65.1` Chromium.

---

## 9. Multi-Source References, Target Adapters & Audit Loop (Milestone 2b)

In addition to committed PNGs (`png`), `pixel-gate` supports freezing and comparing additional reference sources and target runtimes:

- **Reference Capture (`pixel-gate reference capture --config <file> [--refresh] [--acknowledge-copyright]`):** Freezes `html-file`, `url` (requires user copyright acknowledgement—never pass `--acknowledge-copyright` or set `reference.acknowledgeCopyright` on the user's behalf), `screenshot` (Tier C advisory, default `maxDiff: 20`), and `design-file` (Tier B advisory Figma/Penpot/Sketch/XD exports + `scenarios.draft.json`) into `.visual-eval/references/<route-id>/<viewport-name>/`.
- **Target Adapters (`target.kind`):** `static`, `dev-server` (with optional `target.pwa: true` installability checks), and `wordpress` (`@wp-playground/cli` default, `wp-env`, or `existing`).
- **Audit Loop Contract (`--run-id <id> --max-iterations 5`):** Adds `loop` (`runId`, `iteration`, `maxIterations`, `best`, `delta`, `stopReason`, `continue`, `advisory`) to the Section 6 report. Agents obey `loop.continue` / `loop.stopReason` (`passed`, `blocked`, `regression`, `no-progress`, `max-iterations`), revert to `loop.best.iteration` on `regression`, and split large migrations across separate `--run-id` loops instead of exceeding 5 iterations.
- **Playbooks & MCP Context:** `tools/pixel-perfect-gate/skills/pixel-perfect-gate/SKILL.md` includes dedicated playbooks (`html-file to wordpress`, `html-file to pwa`, `screenshot`, `url`, `design-file`) and optional MCP context rules (Figma, Penpot, Sketch, WordPress, Playwright, Chrome DevTools — strictly context-only, never altering `passed`).
- **Eval Dashboard (Milestone 3):** View `.visual-eval/telemetry.jsonl` benchmarks grouped by `model`, `harness`, and `iteration` via `apps/dashboard/bin/dashboard.mjs`.
- **Workflow Samples:** See [`samples/README.md`](./samples/README.md) for 7 self-contained examples (`01`–`07`) and `node tools/pixel-perfect-gate/samples/verify-samples.mjs`. (Note: Samples `03` and `04` demonstrate static previews of a PWA and a WordPress block theme rather than running the `target.pwa` or `target.kind: "wordpress"` runtime adapters.)

---

## 10. GitHub Actions Job Summary

When `GITHUB_STEP_SUMMARY` is set (automatically provided on GitHub Actions runners), `pixel-gate` appends a Markdown summary section (`## Pixel gate`) to that file after each evaluation run (skipped during `pixel-gate reference capture`).

- **What it writes:** Verdict line (`PASS`, `FAIL` with blocking failure count, or `ERROR`), a one-line `Gate 1 | Gate 2 | Gate 3` status, and a table of visual captures (capped at 200 rows; prints `No visual captures were compared.` when no captures ran).
- **Columns:** `Capture` (`<route> / <viewport>` or single-URL ref name), `Diff` (`<n>%` or `n/a`), `Limit` (`<n>%` or `n/a`), `Blocking` (`yes` or `no (advisory)`), and `Result` (`pass`, `fail`, `missing-reference`, or `over limit (advisory)`).
- **Artifacts link:** Links to `[Run artifacts](<GITHUB_SERVER_URL>/<GITHUB_REPOSITORY>/actions/runs/<GITHUB_RUN_ID>#artifacts)` only when all three env vars pass strict validation (`https://` host, `owner/repo`, numeric run ID); otherwise the link is omitted. Followed by a note pointing to `.visual-eval/<route>-<viewport>/` for `actions/upload-artifact`.
- **Opt-outs:** Pass `--no-step-summary`, set `"stepSummary": false` in `pixel-gate.config.json`, or set `PIXEL_GATE_STEP_SUMMARY=0` (or `false`).
- **Redaction & sanitization:** Capture names and error text are redacted (`WORDPRESS_APP_PASSWORD`, `FIGMA_TOKEN`) before Markdown escaping, and bare links (`://`, `www.`) and `@mentions` are neutralized.
- **Never fails the gate:** Summary writing is best-effort and synchronous. Any error logs a single line to stderr and never alters stdout JSON or the exit code.

Sample output:

```markdown
## Pixel gate

**Verdict: FAIL** (2 blocking failure(s))

Gate 1: pass | Gate 2: fail | Gate 3: skipped

| Capture | Diff | Limit | Blocking | Result |
| --- | --- | --- | --- | --- |
| home / desktop | 0% | 0.08% | yes | pass |
| checkout / desktop | 0.4217% | 0.08% | yes | fail |
| pricing / mobile | n/a | n/a | yes | missing-reference |

[Run artifacts](https://github.com/owner/repo/actions/runs/123456789#artifacts) — Diff images are written under `.visual-eval/<route>-<viewport>/` (upload that folder with actions/upload-artifact to see it at that link).
```
