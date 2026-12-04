/**
 * gate1.clipped-text: report only text that is really cut off.
 * False positives: overflow: visible boxes (tight line-height), visually hidden (sr-only) text.
 * Must still fail: overflow hidden boxes, and overflow that a clipping ancestor cuts off.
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

const clipped = (issues) => issues.clippedTextElements.map((e) => e.selector);

test('clipped-text: overflow visible heading with tight line-height is not clipped (CLI)', async () => {
  const run = await runGate(
    ['--url', `${server.baseUrl}/clipped-overflow-visible.html`, '--viewport', '480x400'],
    'clipped-overflow-visible'
  );
  assert.equal(run.json.error, null);
  const ids = findingIds(run.json);
  assert.deepEqual(ids.filter((id) => id.startsWith('gate1.clipped-text.')), []);
  assert.equal(run.json.gates.gate1.passed, true);
});

test('clipped-text: overflow visible box inside a roomy overflow hidden ancestor is not clipped', async () => {
  const issues = await auditHtml(
    browser,
    page('.card { height: 200px; overflow: hidden; } h2 { font-size: 40px; line-height: 1; }', '<div class="card"><h2 class="tight">Ágþy display heading</h2></div>')
  );
  assert.deepEqual(clipped(issues), []);
});

test('clipped-text: overflow hidden box still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page('.box { width: 60px; height: 20px; overflow: hidden; white-space: nowrap; }', '<div class="box">This text is definitely cut off</div>')
  );
  assert.deepEqual(clipped(issues), ['div.box']);
});

test('clipped-text: overflow visible text cut off by an overflow hidden ancestor still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.card { width: 200px; height: 40px; overflow: hidden; } .card p { height: 40px; }',
      '<div class="card"><p class="body">A long paragraph that wraps onto many lines inside a fixed 40px card, so the card hides most of it.</p></div>'
    )
  );
  assert.deepEqual(clipped(issues), ['p.body']);
});

test('clipped-text: overflow visible text cut off by an outer clipping ancestor past a roomy inner one still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.outer { height: 30px; overflow: hidden; } .inner { height: 200px; overflow: hidden; } .p { height: 20px; }',
      '<main><div class="outer"><div class="inner"><p class="p">line one<br>line two<br>line three<br>line four</p></div></div></main>'
    )
  );
  assert.deepEqual(clipped(issues), ['p.p']);
});

test('clipped-text: overflow visible text inside nested roomy clipping ancestors is not clipped', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.outer { height: 200px; overflow: hidden; } .inner { height: 200px; overflow: hidden; } .p { height: 20px; }',
      '<main><div class="outer"><div class="inner"><p class="p">line one<br>line two<br>line three<br>line four</p></div></div></main>'
    )
  );
  assert.deepEqual(clipped(issues), []);
});

test('clipped-text: Tailwind sr-only text is not clipped (CLI)', async () => {
  const run = await runGate(['--url', `${server.baseUrl}/sr-only.html`, '--viewport', '480x400'], 'sr-only');
  assert.equal(run.json.error, null);
  assert.deepEqual(findingIds(run.json).filter((id) => id.startsWith('gate1.clipped-text.')), []);
  assert.equal(run.json.gates.gate1.passed, true);
});

test('clipped-text: clip-path inset(50%) visually hidden text is not clipped', async () => {
  const issues = await auditHtml(
    browser,
    page(
      '.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }',
      '<button>Go<span class="visually-hidden"> to the next page of results</span></button>'
    )
  );
  assert.deepEqual(clipped(issues), []);
});

test('clipped-text: 1px tall in-flow overflow hidden box still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page('.collapsed { height: 1px; overflow: hidden; }', '<div class="collapsed">Collapsed panel whose text nobody can read</div>')
  );
  assert.deepEqual(clipped(issues), ['div.collapsed']);
});

test('clipped-text: absolutely positioned small box that is not visually hidden still fails (must-fail)', async () => {
  const issues = await auditHtml(
    browser,
    page('.badge { position: absolute; top: 8px; left: 8px; width: 40px; height: 20px; overflow: hidden; white-space: nowrap; }', '<span class="badge">Limited time offer</span>')
  );
  assert.deepEqual(clipped(issues), ['span.badge']);
});
