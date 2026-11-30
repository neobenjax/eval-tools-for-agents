# Sample Prompt: Landing Page PNG → Plain HTML

Use the following prompt with your AI coding agent (Antigravity, Cursor, Claude Code):

---

> Build a single, self-contained `output/index.html` landing page for **PulseGrid** that matches `reference/home/desktop.png` (`1440x900`) pixel-for-pixel.
>
> Requirements:
> 1. **Visual fidelity:** Match the header navigation, hero section, primary/secondary CTA buttons, 3-column feature/pricing cards, and footer layout, typography, spacing, and colors from `reference/home/desktop.png`.
> 2. **Basic interactions:**
>    - A **Monthly / Annual** billing toggle button (`#billing-toggle`) that switches the Pro plan price between `$29/mo` and `$24/mo`.
>    - A **"Start Free Trial"** CTA button (`#open-trial-modal`) that opens an accessible modal dialog (`#trial-modal`) with a labeled email input (`#trial-email`) and submit button (`#submit-trial`), plus a close button (`#close-trial-modal`).
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4311` and run `pixel-gate --config pixel-gate.config.json --iteration 1` (up to max 5 iterations), plus `pixel-gate --url http://127.0.0.1:4311/ --gate3-static` and `pixel-gate --config pixel-gate.config.json --scenario cta-and-pricing-toggle`. Fix any `findings[]` until `passed: true` and `exitCode: 0`.
