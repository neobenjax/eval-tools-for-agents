# Sample Prompt: Figma `@2x` Design Export → Responsive Site

Use the following prompt with your AI coding agent:

---

> Build `output/index.html` using the `@2x` Figma exports in `reference/home/desktop.png` (`2880x1800`) and `reference/home/mobile.png` (`780x1688`) and the design tokens in `reference/tokens.json`.
>
> Requirements:
> 1. **@2x DPR fidelity:** Ensure the rendered page at `1440x900` (`dpr: 2`) and `390x844` (`dpr: 2`) matches the exported frames and uses the exact colors, spacing, and typography from `reference/tokens.json`.
> 2. **Newsletter form:** Include a labeled email input (`#newsletter-email`) and submit button (`#newsletter-submit`) that displays `#newsletter-status` on submission.
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4315` and run:
>    - `pixel-gate --config pixel-gate.config.json --dpr 2 --iteration 1`
>    - `pixel-gate --config pixel-gate.config.json --scenario newsletter-signup --iteration 1`
>    Loop up to 5 iterations until `passed: true`.
