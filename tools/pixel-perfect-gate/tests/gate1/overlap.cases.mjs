/**
 * gate1.overlap: report sibling boxes that really overlap.
 * False positives: shapes inside one <svg>, wrapped inline siblings whose bounding boxes span lines.
 * Must still fail: overlapping HTML siblings, overlapping sibling <svg> icons, inline siblings that overlap on one line.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { auditHtml, startServer, runGate, findingIds } from './harness.mjs';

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

const page = (css, body) => `<!DOCTYPE html><html><head><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 480px; padding: 16px; font: 16px/1.4 system-ui, sans-serif; }
${css}
</style></head><body>${body}</body></html>`;

const pairs = (issues) => issues.overlappingSiblings.map((o) => `${o.elA}|${o.elB}`);

test('overlap: shapes inside one <svg> are not layout siblings (CLI)', async () => {
  const run = await runGate(['--url', `${server.baseUrl}/svg-icon.html`, '--viewport', '480x400'], 'svg-icon');
  assert.equal(run.json.error, null);
  assert.deepEqual(findingIds(run.json).filter((id) => id.startsWith('gate1.overlap.')), []);
  assert.equal(run.json.gates.gate1.passed, true);
});

test('overlap: shapes inside a nested <g> are not layout siblings', async () => {
  const issues = await auditHtml(
    browser,
    page('', '<svg width="40" height="40"><g><rect x="0" y="0" width="30" height="30"/><rect x="10" y="10" width="30" height="30"/></g></svg>')
  );
  assert.deepEqual(pairs(issues), []);
});

test('overlap: overlapping sibling <svg> icons still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.row { display: flex; } .row svg { display: block; } .row svg + svg { margin-left: -20px; }',
      '<div class="row"><svg class="a" width="40" height="40"><rect width="40" height="40"/></svg><svg class="b" width="40" height="40"><rect width="40" height="40"/></svg></div>'
    )
  );
  assert.deepEqual(pairs(issues), ['svg|svg']);
});

test('overlap: overlapping block siblings still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page('.card { height: 60px; } .card + .card { margin-top: -30px; }', '<main><div class="card one">One</div><div class="card two">Two</div></main>')
  );
  assert.deepEqual(pairs(issues), ['div.card.one|div.card.two']);
});
