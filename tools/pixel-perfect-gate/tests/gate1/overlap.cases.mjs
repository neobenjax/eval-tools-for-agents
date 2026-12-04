/**
 * gate1.overlap: report sibling boxes that really overlap.
 * False positives: shapes inside one <svg>, wrapped inline siblings whose bounding boxes span lines.
 * Must still fail: overlapping HTML siblings, overlapping sibling <svg> icons (flex and wrapped inline),
 * wrapped inline-block tiles nudged into overlap, inline siblings that overlap on one line,
 * an inline-block sibling pulled over a wrapped inline link, and overlapping HTML boxes inside <foreignObject>.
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

test('overlap: wrapped inline siblings in one paragraph do not overlap (CLI)', async () => {
  const run = await runGate(['--url', `${server.baseUrl}/inline-wrap.html`, '--viewport', '390x844'], 'inline-wrap');
  assert.equal(run.json.error, null);
  assert.deepEqual(findingIds(run.json).filter((id) => id.startsWith('gate1.overlap.')), []);
  assert.equal(run.json.gates.gate1.passed, true);
});

test('overlap: wrapped inline siblings with tight line-height do not overlap', async () => {
  const issues = await auditHtml(
    browser,
    page(
      'h2 { width: 260px; font-size: 32px; line-height: 0.95; }',
      '<h2><span class="lead">Evals that</span> <em class="tail">agents cannot argue with, line after line</em></h2>'
    )
  );
  assert.deepEqual(pairs(issues), []);
});

test('overlap: inline siblings pulled over each other on one line still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page('.price { margin-left: -60px; }', '<p class="row"><span class="label">Total due today</span><span class="price">$120.00</span></p>')
  );
  assert.deepEqual(pairs(issues), ['span.label|span.price']);
});

test('overlap: an inline-block sibling pulled over a wrapped inline link still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.wrap { width: 300px; } .wrap .badge { display: inline-block; width: 120px; height: 24px; margin-left: -80px; background: #eee; }',
      '<div class="wrap"><a class="link" href="/x">a long link that wraps onto a second line here</a><span class="badge">new</span></div>'
    )
  );
  assert.deepEqual(pairs(issues), ['a.link|span.badge']);
});

test('overlap: wrapped inline-block tiles nudged vertically into overlap still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      'div.w { width: 200px; } .t { display: inline-block; width: 120px; height: 48px; vertical-align: top; } .t2 { position: relative; top: -20px; }',
      '<div class="w"><span class="t">A</span><span class="t t2">B</span></div>'
    )
  );
  assert.deepEqual(pairs(issues), ['span.t|span.t.t2']);
});

test('overlap: wrapped inline <svg> icons pulled vertically into overlap still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      'div.icons { width: 70px; } div.icons svg + svg { margin-top: -16px; }',
      '<div class="icons"><svg width="48" height="48"><rect width="48" height="48"/></svg><svg width="48" height="48"><rect width="48" height="48"/></svg></div>'
    )
  );
  assert.deepEqual(pairs(issues), ['svg|svg']);
});

test('overlap: overlapping HTML siblings inside <svg><foreignObject> still fail (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.fo-box { width: 160px; height: 48px; } .fo-box + .fo-box { margin-top: -20px; }',
      '<svg width="200" height="120"><foreignObject width="200" height="120"><div class="fo-box one">One</div><div class="fo-box two">Two</div></foreignObject></svg>'
    )
  );
  assert.deepEqual(pairs(issues), ['div.fo-box.one|div.fo-box.two']);
});
