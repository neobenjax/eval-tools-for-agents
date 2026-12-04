/**
 * Gate 1: Runtime Health & DOM Layout Geometry Audit.
 * Runs inside the same Playwright page session before Gate 2 visual capture.
 */

export function attachRuntimeListeners(page) {
  const consoleErrors = [];
  const networkErrors = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push({
        type: 'console.error',
        text: msg.text(),
        url: msg.location()?.url || '',
      });
    }
  });

  page.on('pageerror', (err) => {
    consoleErrors.push({ type: 'pageerror', text: err.message });
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      networkErrors.push({ url: res.url(), status: res.status(), statusText: res.statusText() });
    }
  });

  page.on('requestfailed', (req) => {
    networkErrors.push({
      url: req.url(),
      status: 0,
      statusText: req.failure()?.errorText || 'requestfailed',
    });
  });

  return { consoleErrors, networkErrors };
}

const DEFAULT_IMAGE_LOAD_TIMEOUT_MS = 5000;

/**
 * Trigger loading="lazy" images without scrolling (so viewport and screenshot
 * position stay unchanged) and wait for all incomplete images to settle
 * (load or error) up to a bounded total timeout.
 */
async function settleImages(page, timeoutMs = DEFAULT_IMAGE_LOAD_TIMEOUT_MS) {
  await page.evaluate(async (maxWaitMs) => {
    const pending = [];
    const cleanups = [];
    const restored = [];

    for (const img of document.querySelectorAll('img')) {
      if (img.complete) continue;
      pending.push(
        new Promise((resolve) => {
          const done = () => {
            img.removeEventListener('load', done);
            img.removeEventListener('error', done);
            resolve();
          };
          cleanups.push(done);
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          // Flipping loading="lazy" to "eager" starts the fetch without
          // changing scroll position or the post-Gate-1 screenshot region.
          if (img.loading === 'lazy') {
            restored.push([img, img.getAttribute('loading')]);
            img.loading = 'eager';
          }
          if (img.complete) done();
        })
      );
    }

    if (pending.length === 0) return;

    let timerId;
    try {
      await Promise.race([
        Promise.all(pending),
        new Promise((resolve) => {
          timerId = setTimeout(resolve, maxWaitMs);
        }),
      ]);
    } finally {
      clearTimeout(timerId);
      for (const cleanup of cleanups) cleanup();
      for (const [img, orig] of restored) {
        if (orig === null) img.removeAttribute('loading');
        else img.setAttribute('loading', orig);
      }
    }
  }, timeoutMs);
}

export async function runLayoutAudit(page, { imageTimeoutMs = DEFAULT_IMAGE_LOAD_TIMEOUT_MS } = {}) {
  await settleImages(page, imageTimeoutMs);
  const domIssues = await page.evaluate(() => {
    const issues = {
      horizontalOverflow: false,
      overflowingElements: [],
      clippedTextElements: [],
      overlappingSiblings: [],
      brokenImages: [],
    };

    const toBox = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    };

    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    if (docWidth > winWidth) {
      issues.horizontalOverflow = true;
    }

    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls =
        typeof el.className === 'string' && el.className.trim()
          ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
          : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };

    const isVisible = (el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity) > 0 &&
        rect.width > 0 &&
        rect.height > 0
      );
    };

    // Skip standard screen-reader-only boxes (absolute/fixed, <= 1x1 px, and
    // zero-clipped via clip: rect(0 0 0 0) or clip-path: inset(50%)) and their
    // descendants so clipped-text does not flag intentional accessible text.
    const isVisuallyHiddenBox = (node) => {
      const st = getComputedStyle(node);
      if (st.position !== 'absolute' && st.position !== 'fixed') return false;
      const r = node.getBoundingClientRect();
      if (r.width > 1 || r.height > 1) return false;
      const hasZeroClip =
        /^rect\(\s*0(?:px)?[,\s]+0(?:px)?[,\s]+0(?:px)?[,\s]+0(?:px)?\s*\)$/i.test(st.clip);
      const hasZeroClipPath = /^inset\(\s*(?:50%|100%)(?:\s+(?:50%|100%)){0,3}\s*\)$/i.test(
        st.clipPath
      );
      return hasZeroClip || hasZeroClipPath;
    };

    const isVisuallyHidden = (el) => {
      for (
        let cur = el;
        cur && cur !== document.body && cur !== document.documentElement;
        cur = cur.parentElement
      ) {
        if (isVisuallyHiddenBox(cur)) return true;
      }
      return false;
    };

    // Text that spills past its own box (e.g. tight line-height on overflow: visible)
    // is only clipped if this element uses hidden/clip on that axis, or any hidden/clip
    // ancestor before the first scrollable (auto/scroll) ancestor cuts off the spilled extent.
    const isClippedOnAxis = (el, style, rect, axis) => {
      const spills =
        axis === 'y'
          ? el.scrollHeight > el.clientHeight + 2
          : el.scrollWidth > el.clientWidth + 2;
      if (!spills) return false;

      const overflow = axis === 'y' ? style.overflowY : style.overflowX;
      if (overflow === 'hidden' || overflow === 'clip') return true;
      if (overflow !== 'visible') return false;

      const contentEnd =
        axis === 'y'
          ? rect.top + el.clientTop + el.scrollHeight
          : rect.left + el.clientLeft + el.scrollWidth;

      for (
        let anc = el.parentElement;
        anc && anc !== document.documentElement;
        anc = anc.parentElement
      ) {
        const ancStyle = getComputedStyle(anc);
        const ancOverflow = axis === 'y' ? ancStyle.overflowY : ancStyle.overflowX;
        if (ancOverflow === 'visible') continue;
        if (ancOverflow !== 'hidden' && ancOverflow !== 'clip') return false;

        const ancRect = anc.getBoundingClientRect();
        const ancClientEnd =
          axis === 'y'
            ? ancRect.top + anc.clientTop + anc.clientHeight
            : ancRect.left + anc.clientLeft + anc.clientWidth;
        if (contentEnd > ancClientEnd + 2) return true;
      }

      return false;
    };

    for (const el of document.querySelectorAll('body *')) {
      if (!isVisible(el)) continue;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();

      if (rect.right > winWidth + 1 && style.position !== 'fixed') {
        issues.overflowingElements.push({
          selector: describe(el),
          box: toBox(el),
          rightEdge: Math.round(rect.right),
          viewportWidth: winWidth,
        });
      }

      const hasEllipsis = style.textOverflow === 'ellipsis';
      const hasOnlyInlineChildren = Array.from(el.children).every((c) =>
        ['inline', 'inline-block'].includes(getComputedStyle(c).display)
      );

      if (
        !hasEllipsis &&
        !isVisuallyHidden(el) &&
        (el.children.length === 0 || hasOnlyInlineChildren) &&
        el.textContent.trim().length > 0
      ) {
        if (isClippedOnAxis(el, style, rect, 'y') || isClippedOnAxis(el, style, rect, 'x')) {
          issues.clippedTextElements.push({
            selector: describe(el),
            box: toBox(el),
            textPreview: el.textContent.trim().slice(0, 40),
            scrollSize: `${el.scrollWidth}x${el.scrollHeight}`,
            clientSize: `${el.clientWidth}x${el.clientHeight}`,
          });
        }
      }
    }

    const REPLACED_INLINE_TAGS = new Set([
      'img',
      'video',
      'canvas',
      'iframe',
      'input',
      'select',
      'textarea',
      'button',
      'object',
      'embed',
      'audio',
    ]);

    // Only plain, non-replaced HTML elements with display:inline break across lines
    // into text line fragments; replaced/atomic inline boxes (svg, img, form controls,
    // inline-block, inline-flex, etc.) keep the normal > 2px overlap rule.
    const isInlineTextFragment = (el, display) =>
      display === 'inline' &&
      el instanceof HTMLElement &&
      !REPLACED_INLINE_TAGS.has(el.tagName.toLowerCase());

    const getSiblingRects = (el, fragment) => {
      // Wrapped display:inline text elements have a bounding box spanning all lines;
      // compare their per-line fragments instead.
      if (fragment) {
        return Array.from(el.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      }
      return [el.getBoundingClientRect()];
    };

    const findOverlap = (rectsA, rectsB, bothFragments) => {
      for (const r1 of rectsA) {
        for (const r2 of rectsB) {
          const overlapX = Math.max(0, Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left));
          const overlapY = Math.max(0, Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top));
          if (overlapX <= 2 || overlapY <= 2) continue;
          // With tight line-height, consecutive-line fragments from non-replaced
          // display:inline text can touch vertically by a few px; require same-line
          // vertical overlap (>= half the shorter fragment) only when both sides are
          // such line fragments.
          if (bothFragments && overlapY < Math.min(r1.height, r2.height) * 0.5) continue;
          return { overlapX, overlapY };
        }
      }
      return null;
    };

    // Sibling overlap check (respects data-allow-overlap)
    for (const parent of document.querySelectorAll('body *')) {
      if (!isVisible(parent) || parent.hasAttribute('data-allow-overlap')) continue;
      // SVG shapes (rect, path, circle, g) intentionally overlap to draw icons;
      // only skip SVG containers, except <foreignObject> whose children are HTML.
      if (parent instanceof SVGElement && parent.tagName.toLowerCase() !== 'foreignobject') continue;
      const children = [];
      for (const child of parent.children) {
        if (!isVisible(child) || child.hasAttribute('data-allow-overlap')) continue;
        const st = getComputedStyle(child);
        if (st.position !== 'static' && st.position !== 'relative') continue;
        const fragment = isInlineTextFragment(child, st.display);
        children.push({
          el: child,
          fragment,
          rects: getSiblingRects(child, fragment),
        });
      }

      for (let i = 0; i < children.length; i++) {
        for (let j = i + 1; j < children.length; j++) {
          const hit = findOverlap(
            children[i].rects,
            children[j].rects,
            children[i].fragment && children[j].fragment
          );
          if (hit) {
            issues.overlappingSiblings.push({
              selector: describe(children[i].el),
              box: toBox(children[i].el),
              parent: describe(parent),
              elA: describe(children[i].el),
              elB: describe(children[j].el),
              overlapPx: `${Math.round(hit.overlapX)}x${Math.round(hit.overlapY)}`,
            });
          }
        }
      }
    }

    for (const img of document.querySelectorAll('img')) {
      if (!img.complete || img.naturalWidth === 0) {
        issues.brokenImages.push({
          selector: describe(img),
          box: toBox(img),
          src: img.getAttribute('src') || '(no src)',
          alt: img.alt || '',
          ...(img.complete ? {} : { timedOut: true }),
        });
      }
    }

    return { viewport: `${winWidth}x${window.innerHeight}`, issues };
  });

  return domIssues;
}
