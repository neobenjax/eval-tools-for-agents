# Sample Prompt: Single-File HTML Prototype → PWA

Use the following prompt with your AI coding agent:

---

> Convert `reference/prototype.html` into an installable, zero-dependency PWA inside `output/` that matches `reference/home/desktop.png` (`1280x800`) and `reference/home/mobile.png` (`390x844`) pixel-for-pixel.
>
> Requirements:
> 1. **PWA artifacts:** Add `output/manifest.json` (`name`, `short_name`, `start_url`, `display: "standalone"`, `icons`), `output/icons/icon.svg`, and `output/sw.js` registering an offline-first cache, and link them in `output/index.html`.
> 2. **Functional parity:** Preserve the exact task-creation form (`#task-input`, `#add-task-btn`), task list (`#task-list`), and filter buttons (`#filter-all`, `#filter-open`).
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4313` and run:
>    - `pixel-gate --config pixel-gate.config.json --iteration 1`
>    - `pixel-gate --url http://127.0.0.1:4313/ --gate3-static`
>    - `pixel-gate --config pixel-gate.config.json --scenario task-add-and-filter --iteration 1`
>    Loop up to 5 iterations until `passed: true`.
