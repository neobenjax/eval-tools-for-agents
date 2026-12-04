/**
 * gate1.broken-image: report images that failed, not images the browser has not requested yet.
 * False positive: loading="lazy" images below the fold (viewport and --full-page runs).
 * Must still fail: 404 images (eager and lazy, above and below the fold) and images that do not decode.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { auditUrl, startServer, runGate, findingIds } from './harness.mjs';

let browser;
let server;
test.before(async () => {
  browser = await chromium.launch();
  server = await startServer();
});
test.after(async () => {
  await browser?.close();
  await server?.close();
});

const brokenIds = (json) => findingIds(json).filter((id) => id.startsWith('gate1.broken-image.'));

for (const fullPage of [false, true]) {
  const label = fullPage ? '--full-page' : 'viewport';
  test(`broken-image: lazy images below the fold are not broken (CLI, ${label})`, async () => {
    const args = ['--url', `${server.baseUrl}/lazy-below-fold.html`, '--viewport', '390x844'];
    if (fullPage) args.push('--full-page');
    const run = await runGate(args, `lazy-${fullPage ? 'full' : 'viewport'}`);
    assert.equal(run.json.error, null);
    assert.deepEqual(brokenIds(run.json), []);
    assert.equal(run.json.gates.gate1.passed, true);
  });
}

const brokenSelectors = async (fixture) => {
  const issues = await auditUrl(browser, `${server.baseUrl}/${fixture}`, { width: 390, height: 844 });
  return issues.brokenImages.map((img) => img.selector).sort();
};

test('broken-image: 404 images still fail, eager above the fold and lazy below it (must-fail)', async () => {
  assert.deepEqual(await brokenSelectors('lazy-404.html'), ['img.hero', 'img.lazy-missing']);
});

test('broken-image: a lazy image that does not decode fails, a good lazy image next to it passes', async () => {
  assert.deepEqual(await brokenSelectors('lazy-corrupt.html'), ['img.lazy-corrupt']);
});
