# Sample Prompt: Site Screenshot → Matching HTML Site

Use the following prompt with your AI coding agent:

---

> Build `output/index.html` matching the layout and visual design of `reference/home/desktop.png` (`1280x800`) and `reference/home/desktop.landmarks.json`.
>
> Requirements:
> 1. **Dynamic masking:** Keep the live status clock inside `#live-clock` so `pixel-gate` can mask it via `"masks": ["#live-clock"]` in `pixel-gate.config.json`.
> 2. **Landmark alignment:** Ensure `header`, `nav`, `main`, and `footer` match `reference/home/desktop.landmarks.json` within `4` CSS px.
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4316` and run:
>    - `pixel-gate --url http://127.0.0.1:4316/ --ref reference/home/desktop.png --mode wireframe --iteration 1`
>    - `pixel-gate --config pixel-gate.config.json --iteration 1`
>    Loop up to 5 iterations until `passed: true`.
