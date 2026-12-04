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

export async function runLayoutAudit(page) {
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

      const isScrollableY = ['auto', 'scroll'].includes(style.overflowY);
      const isScrollableX = ['auto', 'scroll'].includes(style.overflowX);
      const hasEllipsis = style.textOverflow === 'ellipsis';
      const hasOnlyInlineChildren = Array.from(el.children).every((c) =>
        ['inline', 'inline-block'].includes(getComputedStyle(c).display)
      );

      if (
        !isScrollableY &&
        !isScrollableX &&
        !hasEllipsis &&
        (el.children.length === 0 || hasOnlyInlineChildren) &&
        el.textContent.trim().length > 0
      ) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) {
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

    const isInlineLevel = (display) => display === 'inline' || display.startsWith('inline-');

    const getSiblingRects = (el, display) => {
      // Wrapped display:inline elements have a bounding box spanning all lines;
      // compare their per-line fragments instead.
      if (display === 'inline') {
        return Array.from(el.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
      }
      return [el.getBoundingClientRect()];
    };

    const findOverlap = (rectsA, rectsB, bothInlineLevel) => {
      for (const r1 of rectsA) {
        for (const r2 of rectsB) {
          const overlapX = Math.max(0, Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left));
          const overlapY = Math.max(0, Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top));
          if (overlapX <= 2 || overlapY <= 2) continue;
          // With tight line-height, consecutive-line inline fragments can touch vertically
          // by a few px; require same-line vertical overlap (>= half the shorter fragment).
          if (bothInlineLevel && overlapY < Math.min(r1.height, r2.height) * 0.5) continue;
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
        children.push({
          el: child,
          inlineLevel: isInlineLevel(st.display),
          rects: getSiblingRects(child, st.display),
        });
      }

      for (let i = 0; i < children.length; i++) {
        for (let j = i + 1; j < children.length; j++) {
          const hit = findOverlap(
            children[i].rects,
            children[j].rects,
            children[i].inlineLevel && children[j].inlineLevel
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
        });
      }
    }

    return { viewport: `${winWidth}x${window.innerHeight}`, issues };
  });

  return domIssues;
}
