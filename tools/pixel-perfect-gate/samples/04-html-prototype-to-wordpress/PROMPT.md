# Sample Prompt: Single-File HTML Prototype → WordPress Block Theme

Use the following prompt with your AI coding agent:

---

> Convert `reference/prototype.html` into a WordPress Block Theme under `output/wp-theme/` (`style.css`, `theme.json`, `functions.php`, `templates/index.html`, `parts/header.html`, `parts/footer.html`) and a logged-out rendered preview at `output/index.html`.
>
> Requirements:
> 1. **Region parity (`--selector main`):** The `<main>` region in `output/index.html` must match `reference/home/desktop.png` pixel-for-pixel.
> 2. **No inline `<script>` in block templates:** Enqueue the FAQ accordion script via `functions.php` (`wp_enqueue_script`) so WordPress `unfiltered_html` restrictions do not break interactivity.
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4314` and run:
>    - `pixel-gate --config pixel-gate.config.json --selector main --iteration 1`
>    - `pixel-gate --config pixel-gate.config.json --scenario faq-accordion --iteration 1`
>    Loop up to 5 iterations until `passed: true`.
