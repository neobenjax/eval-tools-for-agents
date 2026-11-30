# Sample Prompt: Live URL Clone (Design + Functionality)

Use the following prompt with your AI coding agent:

---

> Clone the storefront in `reference/live-source.html` (and its frozen capture `reference/home/desktop.png` after applying `reference/prepare.json`) into `output/index.html`.
>
> Requirements:
> 1. **Visual & normalization parity:** Match `reference/home/desktop.png` (`1280x800`) without the dismissed cookie banner, and keep `#promo-ticker` as the masked dynamic region.
> 2. **Functional parity:** Implement live product search (`#catalog-search`) and the **"Add to Cart"** button (`#add-cart-1`) updating `#cart-count` and `#checkout-ready`.
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4317` and run:
>    - `pixel-gate --config pixel-gate.config.json --iteration 1`
>    - `pixel-gate --config pixel-gate.config.json --scenario search-and-checkout --iteration 1`
>    Loop up to 5 iterations until `passed: true`.
