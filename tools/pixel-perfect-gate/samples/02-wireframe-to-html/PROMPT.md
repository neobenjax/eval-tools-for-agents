# Sample Prompt: Wireframe → Styled HTML

Use the following prompt with your AI coding agent:

---

> Build `output/index.html` for a developer documentation portal (**DocFlow**) using `reference/home/desktop.png` and `reference/home/desktop.landmarks.json` as the structural layout reference.
>
> Requirements:
> 1. **Landmark geometry (`<= 4` CSS px):** Keep the exact bounding boxes (`x`, `y`, `width`, `height`) for `header`, `nav`, `main`, and `footer` matching `reference/home/desktop.landmarks.json`.
> 2. **Visual styling:** Apply a clean, modern light theme (indigo accent `#4338ca`, crisp cards, readable typography). Color and decorative differences are expected and allowed in wireframe mode.
> 3. **Verification loop:** Serve `output/` on `http://127.0.0.1:4312` and run `pixel-gate --url http://127.0.0.1:4312/ --ref reference/home/desktop.png --mode wireframe --iteration 1` (max 5 iterations) until `passed: true`.
