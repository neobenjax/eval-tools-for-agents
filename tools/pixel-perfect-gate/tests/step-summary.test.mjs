import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {
  escapeMarkdown,
  buildStepSummary,
  writeStepSummary,
} from '../src/step-summary.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const fixturesDir = path.join(pkgRoot, 'tests', 'fixtures');
const cliPath = path.join(pkgRoot, 'bin', 'pixel-gate.mjs');

function makeTmpDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `pixel-gate-summary-${label}-`));
}

function countUnescapedPipes(line) {
  let count = 0;
  let backslashes = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') {
      backslashes++;
    } else {
      if (line[i] === '|' && backslashes % 2 === 0) {
        count++;
      }
      backslashes = 0;
    }
  }
  return count;
}

test('writeStepSummary is a no-op when GITHUB_STEP_SUMMARY is unset or whitespace', () => {
  const dir = makeTmpDir('noop');
  try {
    const filePath = path.join(dir, 'summary.md');
    const report = { passed: true, error: null, gates: { gate1: { passed: true }, gate2: { passed: true, skipped: true }, gate3: { passed: true, skipped: true } } };

    assert.equal(writeStepSummary({ report, env: {} }), false);
    assert.equal(writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: '   ' } }), false);
    assert.equal(fs.existsSync(filePath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('writeStepSummary respects opt-out via PIXEL_GATE_STEP_SUMMARY and enabled=false', () => {
  const dir = makeTmpDir('optout');
  try {
    const filePath = path.join(dir, 'summary.md');
    const report = { passed: true, error: null, gates: {} };

    assert.equal(writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: filePath, PIXEL_GATE_STEP_SUMMARY: '0' } }), false);
    assert.equal(writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: filePath, PIXEL_GATE_STEP_SUMMARY: 'false' } }), false);
    assert.equal(writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: filePath, PIXEL_GATE_STEP_SUMMARY: 'FALSE' } }), false);
    assert.equal(writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: filePath }, enabled: false }), false);
    assert.equal(fs.existsSync(filePath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('writeStepSummary appends without overwriting existing content', () => {
  const dir = makeTmpDir('append');
  try {
    const filePath = path.join(dir, 'summary.md');
    fs.writeFileSync(filePath, 'Existing header\n', 'utf8');
    const report = {
      passed: true,
      error: null,
      gates: {
        gate1: { passed: true },
        gate2: { passed: true, skipped: true },
        gate3: { passed: true, skipped: true },
      },
    };
    const ok = writeStepSummary({ report, env: { GITHUB_STEP_SUMMARY: filePath } });
    assert.equal(ok, true);
    const content = fs.readFileSync(filePath, 'utf8');
    assert.ok(content.startsWith('Existing header\n'));
    assert.ok(content.includes('## Pixel gate'));
    assert.ok(content.includes('**Verdict: PASS**'));
    assert.ok(content.includes('No visual captures were compared.'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildStepSummary formats table rows for pass, fail, advisory over-limit, missing-reference, diff and limit', () => {
  const report = {
    passed: false,
    error: null,
    findings: [
      { id: 'gate2.region.1.checkout.desktop', severity: 'fail' },
      { id: 'gate2.missing-reference.pricing.mobile', severity: 'fail' },
      { id: 'gate2.region.1.hero.desktop', severity: 'info' },
    ],
    gates: {
      gate1: { passed: true },
      gate2: {
        passed: false,
        skipped: false,
        checks: [
          { route: 'home', viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5, tier: 'A' },
          { route: 'checkout', viewport: 'desktop', passed: false, mismatchPct: 0.0312, thresholdPct: 99.92 },
          { route: 'hero', viewport: 'desktop', passed: true, mismatchPct: 25.5, thresholdPct: 80, tier: 'B' },
          { route: 'card', viewport: 'mobile', passed: true, mismatchPct: null, thresholdPct: 99.5, tier: 'C' },
        ],
      },
      gate3: { passed: true, skipped: true },
    },
  };

  const md = buildStepSummary({
    report,
    missingReferences: [{ route: 'pricing', viewport: 'mobile' }],
    env: {},
  });

  assert.ok(md.includes('## Pixel gate'));
  assert.ok(md.includes('**Verdict: FAIL** (2 blocking failure(s))'));
  assert.ok(md.includes('Gate 1: pass | Gate 2: fail | Gate 3: skipped'));
  assert.ok(md.includes('| Capture | Diff | Limit | Blocking | Result |'));
  assert.ok(md.includes('| home / desktop | 0% | 0.5% | yes | pass |'));
  assert.ok(md.includes('| checkout / desktop | 0.0312% | 0.08% | yes | fail |'));
  assert.ok(md.includes('| hero / desktop | 25.5% | 20% | no (advisory) | over limit (advisory) |'));
  assert.ok(md.includes('| card / mobile | n/a | 0.5% | no (advisory) | pass |'));
  assert.ok(md.includes('| pricing / mobile | n/a | n/a | yes | missing-reference |'));
});

test('buildStepSummary handles single-URL mode and PASS/FAIL/ERROR verdicts', () => {
  const passSingle = buildStepSummary({
    report: {
      passed: true,
      error: null,
      gates: {
        gate1: { passed: true },
        gate2: { passed: true, skipped: false, mismatchPct: 0.0312 },
        gate3: { passed: true, skipped: true },
      },
    },
    single: { name: 'ref.png', maxDiff: 0.5 },
    env: {},
  });
  assert.ok(passSingle.includes('**Verdict: PASS**'));
  assert.ok(passSingle.includes('| ref.png | 0.0312% | 0.5% | yes | pass |'));

  const errSummary = buildStepSummary({
    report: {
      passed: false,
      error: { message: 'Timeout <3000ms> | failed\nline2' },
      gates: {
        gate1: { passed: true, skipped: true },
        gate2: { passed: true, skipped: true },
        gate3: { passed: true, skipped: true },
      },
    },
    env: {},
  });
  assert.ok(errSummary.includes('**Verdict: ERROR** - Timeout \\<3000ms\\> \\| failed line2'));
  assert.ok(errSummary.includes('Gate 1: skipped | Gate 2: skipped | Gate 3: skipped'));
});

test('buildStepSummary and writeStepSummary do not throw on malformed reports', () => {
  for (const bad of [null, undefined, {}, { gates: null }, { error: 'raw error' }]) {
    const md = buildStepSummary({ report: bad, env: {} });
    assert.ok(typeof md === 'string' && md.includes('## Pixel gate'));
  }

  const dir = makeTmpDir('malformed');
  try {
    const filePath = path.join(dir, 'summary.md');
    assert.equal(writeStepSummary({ report: null, env: { GITHUB_STEP_SUMMARY: filePath } }), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('writeStepSummary catches fsImpl errors, logs message, and returns false', () => {
  const logged = [];
  const badFs = {
    appendFileSync() {
      throw new Error('EACCES: permission denied');
    },
  };
  const ok = writeStepSummary({
    report: { passed: true, error: null, gates: {} },
    env: { GITHUB_STEP_SUMMARY: '/nonexistent/path/summary.md' },
    fsImpl: badFs,
    log: (msg) => logged.push(msg),
  });
  assert.equal(ok, false);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /EACCES: permission denied/);
});

test('escapeMarkdown and table rows prevent raw pipe, newline, HTML, and link injection', () => {
  const longText = 'a'.repeat(250);
  const truncated = escapeMarkdown(longText);
  assert.equal(truncated.length, 200);
  assert.ok(truncated.endsWith('…'));

  const report = {
    passed: true,
    error: null,
    gates: {
      gate1: { passed: true },
      gate2: {
        passed: true,
        skipped: false,
        checks: [
          { route: 'a|b', viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 },
          { route: 'x`\n# h', viewport: 'v\r\n2', passed: true, mismatchPct: 0, thresholdPct: 99.5 },
          { route: '<img src=x onerror=1>', viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 },
          { route: '[l](http://e)', viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 },
        ],
      },
      gate3: { passed: true, skipped: true },
    },
  };

  const md = buildStepSummary({ report, env: {} });
  const tableLines = md.split('\n').filter((line) => line.startsWith('|'));
  // 1 header + 1 separator + 4 data rows = 6 lines
  assert.equal(tableLines.length, 6);
  for (const line of tableLines) {
    assert.equal(countUnescapedPipes(line), 6, `Expected 6 unescaped pipes in: ${line}`);
  }
  assert.ok(!md.includes('<img src=x onerror=1>'));
  assert.ok(md.includes('\\<img src=x onerror=1\\>'));
  assert.ok(!md.includes('[l](http://e)'));
  assert.ok(md.includes('\\[l\\]\\(http\\://e\\)'));
});

test('writeStepSummary redacts secrets with Markdown characters before escaping and tolerates throwing redact', () => {
  const dir = makeTmpDir('redact');
  try {
    const filePath = path.join(dir, 'summary.md');
    const secret = 'ab*c_d!e|f<g>h';
    const escapedSecret = escapeMarkdown(secret);
    const redact = (s) => String(s ?? '').split(secret).join('[REDACTED]');

    const report = {
      passed: false,
      error: { message: `Figma request failed for token ${secret}` },
      gates: {
        gate1: { passed: true },
        gate2: {
          passed: true,
          skipped: false,
          checks: [
            { route: `route-${secret}`, viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 },
          ],
        },
        gate3: { passed: true, skipped: true },
      },
    };

    const ok = writeStepSummary({
      report,
      env: { GITHUB_STEP_SUMMARY: filePath },
      redact,
    });
    assert.equal(ok, true);
    const content = fs.readFileSync(filePath, 'utf8');
    assert.ok(!content.includes(secret), 'Raw secret must not appear in summary');
    assert.ok(!content.includes(escapedSecret), 'Escaped secret must not appear in summary');
    assert.ok(content.includes(escapeMarkdown('[REDACTED]')), 'Redacted placeholder must appear in summary');

    // A throwing redact callback falls back to identity and does not crash.
    const mdFallback = buildStepSummary({
      report: { passed: true, error: null, gates: { gate1: { passed: true }, gate2: { passed: true, skipped: false, checks: [{ route: 'home', viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 }] }, gate3: { passed: true, skipped: true } } },
      env: {},
      redact: () => {
        throw new Error('redact boom');
      },
    });
    assert.ok(mdFallback.includes('| home / desktop |'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('escapeMarkdown and buildStepSummary neutralize autolinks and @mentions', () => {
  const report = {
    passed: true,
    error: null,
    gates: {
      gate1: { passed: true },
      gate2: {
        passed: true,
        skipped: false,
        checks: [
          {
            route: 'https://evil.example/x www.evil.example WWW.UPPER.EXAMPLE @org/team',
            viewport: 'desktop',
            passed: true,
            mismatchPct: 0,
            thresholdPct: 99.5,
          },
        ],
      },
      gate3: { passed: true, skipped: true },
    },
  };

  const md = buildStepSummary({ report, env: {} });
  assert.equal(/(?<!\\):\/\//.test(md), false, `Found unescaped :// in:\n${md}`);
  assert.equal(/(?<!\\)@/.test(md), false, `Found unescaped @ in:\n${md}`);
  assert.equal(/(?<!\\)www\./i.test(md), false, `Found unescaped www. in:\n${md}`);
  assert.ok(md.includes('https\\://evil.example/x'));
  assert.ok(md.includes('www\\.evil.example'));
  assert.ok(md.includes('WWW\\.UPPER.EXAMPLE'));
  assert.ok(md.includes('\\@org/team'));
});

test('escapeMarkdown truncates by code point without splitting surrogate pairs', () => {
  const loneSurrogateRe = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  const emojis = '😀'.repeat(300);
  const out = escapeMarkdown(emojis);
  assert.equal(Array.from(out).length, 200);
  assert.ok(out.endsWith('…'));
  assert.equal(loneSurrogateRe.test(out), false, 'Truncated emoji string must not contain lone surrogates');

  const md = buildStepSummary({
    report: {
      passed: true,
      error: null,
      gates: {
        gate1: { passed: true },
        gate2: {
          passed: true,
          skipped: false,
          checks: [{ route: emojis, viewport: 'desktop', passed: true, mismatchPct: 0, thresholdPct: 99.5 }],
        },
        gate3: { passed: true, skipped: true },
      },
    },
    env: {},
  });
  assert.equal(loneSurrogateRe.test(md), false, 'Summary output must not contain lone surrogates');
});

test('artifacts run link is built for valid GitHub env and omitted for malicious or invalid env', () => {
  const report = { passed: true, error: null, gates: {} };

  const valid = buildStepSummary({
    report,
    env: {
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/repo-name_1.0',
      GITHUB_RUN_ID: '123456789',
    },
  });
  assert.ok(valid.includes('[Run artifacts](https://github.com/owner/repo-name_1.0/actions/runs/123456789#artifacts)'));
  assert.ok(valid.includes('Diff images are written under `.visual-eval/<route>-<viewport>/`'));

  const maliciousCases = [
    {
      GITHUB_SERVER_URL: 'javascript:alert(1)',
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '123',
    },
    {
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/repo with space',
      GITHUB_RUN_ID: '123',
    },
    {
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/repo\nmalicious',
      GITHUB_RUN_ID: '123',
    },
    {
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '123abc',
    },
  ];

  for (const env of maliciousCases) {
    const out = buildStepSummary({ report, env });
    assert.ok(!out.includes('[Run artifacts]('), `Link should be omitted for env: ${JSON.stringify(env)}`);
    assert.ok(out.includes('Diff images are written under `.visual-eval/<route>-<viewport>/`'));
  }
});

test('table is truncated at 200 rows with overflow notice', () => {
  const checks = [];
  for (let i = 0; i < 205; i++) {
    checks.push({
      route: `route-${i}`,
      viewport: 'desktop',
      passed: true,
      mismatchPct: 0,
      thresholdPct: 99.5,
    });
  }
  const md = buildStepSummary({
    report: {
      passed: true,
      error: null,
      gates: {
        gate1: { passed: true },
        gate2: { passed: true, skipped: false, checks },
        gate3: { passed: true, skipped: true },
      },
    },
    env: {},
  });

  const tableLines = md.split('\n').filter((line) => line.startsWith('|'));
  // 1 header + 1 separator + 200 data rows = 202 lines
  assert.equal(tableLines.length, 202);
  assert.ok(md.includes('... 5 more rows not shown'));
  assert.ok(md.includes('| route-199 / desktop |'));
  assert.ok(!md.includes('| route-200 / desktop |'));
});

test('e2e CLI: writes GitHub Actions job summary, respects --no-step-summary and unset GITHUB_STEP_SUMMARY', async () => {
  const workDir = makeTmpDir('cli');
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const filePath = path.join(fixturesDir, cleanUrl.replace(/^\//, ''));
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(filePath).pipe(res);
  });

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    // Generate reference PNG for route "home" at 480x280; leave route "missing" without a reference PNG.
    const refDir = path.join(workDir, 'references', 'home');
    fs.mkdirSync(refDir, { recursive: true });
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 480, height: 280 }, deviceScaleFactor: 1 });
      await page.goto(`${baseUrl}/passing-card.html`, { waitUntil: 'networkidle' });
      await page.screenshot({ path: path.join(refDir, 'desktop.png') });
      await page.close();
    } finally {
      await browser.close();
    }

    const config = {
      baseUrl,
      viewports: [{ name: 'desktop', width: 480, height: 280 }],
      routes: [
        { id: 'home', path: '/passing-card.html' },
        { id: 'missing', path: '/passing-card.html' },
      ],
      references: 'references',
      maxDiff: 0.5,
    };
    fs.writeFileSync(path.join(workDir, 'pixel-gate.config.json'), JSON.stringify(config, null, 2));

    const runCli = async (args, envOverrides) => {
      const env = { ...process.env };
      delete env.PIXEL_GATE_STEP_SUMMARY;
      delete env.GITHUB_STEP_SUMMARY;
      Object.assign(env, envOverrides);
      try {
        const { stdout, stderr } = await execFileAsync(process.execPath, [cliPath, ...args], {
          cwd: workDir,
          env,
          encoding: 'utf8',
        });
        return { code: 0, stdout, stderr, json: JSON.parse(stdout) };
      } catch (err) {
        return { code: err.code ?? 1, stdout: err.stdout || '', stderr: err.stderr || '', json: JSON.parse(err.stdout || '{}') };
      }
    };

    // 1. With GITHUB_STEP_SUMMARY set -> writes table with pass row and missing-reference row
    const summaryFile = path.join(workDir, 'step-summary.md');
    const r1 = await runCli(['--out', '.visual-eval'], { GITHUB_STEP_SUMMARY: summaryFile });
    assert.equal(r1.code, 1);
    assert.equal(r1.json.schemaVersion, 1);
    assert.equal(r1.json.passed, false);
    assert.equal(fs.existsSync(summaryFile), true);
    const md = fs.readFileSync(summaryFile, 'utf8');
    assert.ok(md.includes('## Pixel gate'));
    assert.ok(md.includes('| Capture | Diff | Limit | Blocking | Result |'));
    assert.ok(md.includes('| home / desktop | 0% | 0.5% | yes | pass |'));
    assert.ok(md.includes('| missing / desktop | n/a | n/a | yes | missing-reference |'));

    // 2. With --no-step-summary -> summary file is not created/touched
    const summaryFile2 = path.join(workDir, 'step-summary-disabled.md');
    const r2 = await runCli(['--out', '.visual-eval', '--no-step-summary'], { GITHUB_STEP_SUMMARY: summaryFile2 });
    assert.equal(r2.code, 1);
    assert.equal(r2.json.schemaVersion, 1);
    assert.equal(fs.existsSync(summaryFile2), false);

    // 3. With GITHUB_STEP_SUMMARY unset -> no summary file created
    const summaryFile3 = path.join(workDir, 'step-summary-unset.md');
    const r3 = await runCli(['--out', '.visual-eval'], {});
    assert.equal(r3.code, 1);
    assert.equal(r3.json.schemaVersion, 1);
    assert.equal(fs.existsSync(summaryFile3), false);

    // 4. With config stepSummary: false -> summary file is not created even with GITHUB_STEP_SUMMARY set
    const noSummaryConfigPath = path.join(workDir, 'pixel-gate.no-summary.config.json');
    fs.writeFileSync(noSummaryConfigPath, JSON.stringify({ ...config, stepSummary: false }, null, 2));
    const summaryFile4 = path.join(workDir, 'step-summary-config-disabled.md');
    const r4 = await runCli(['--config', noSummaryConfigPath, '--out', '.visual-eval'], {
      GITHUB_STEP_SUMMARY: summaryFile4,
    });
    assert.equal(r4.code, 1);
    assert.equal(r4.json.schemaVersion, 1);
    assert.equal(fs.existsSync(summaryFile4), false);

    // 5. With GITHUB_STEP_SUMMARY inside a non-existent directory -> identical exit/stdout, stderr warns
    const missingDirSummary = path.join(workDir, 'nonexistent-dir', 'nested', 'summary.md');
    const r5 = await runCli(['--out', '.visual-eval'], { GITHUB_STEP_SUMMARY: missingDirSummary });
    assert.equal(r5.code, r3.code);
    assert.equal(r5.json.passed, r3.json.passed);
    assert.equal(r5.json.exitCode, r3.json.exitCode);
    assert.deepEqual(
      r5.json.findings.map((f) => f.id),
      r3.json.findings.map((f) => f.id),
    );
    assert.ok(r5.stderr.includes('could not write step summary'));

    // 6. With FIGMA_TOKEN containing Markdown chars and an error report (bad config) -> summary never contains token
    const figmaSecret = 'ab*c_d!e|f<g>h';
    const badConfigPath = path.join(workDir, 'bad-config.json');
    fs.writeFileSync(badConfigPath, figmaSecret, 'utf8');
    const summaryFile6 = path.join(workDir, 'step-summary-redacted.md');
    const r6 = await runCli(['--config', badConfigPath, '--out', '.visual-eval'], {
      GITHUB_STEP_SUMMARY: summaryFile6,
      FIGMA_TOKEN: figmaSecret,
    });
    assert.equal(r6.code, 1);
    assert.ok(r6.json.error !== null);
    assert.equal(fs.existsSync(summaryFile6), true);
    const md6 = fs.readFileSync(summaryFile6, 'utf8');
    assert.ok(!md6.includes(figmaSecret), 'Raw FIGMA_TOKEN must not appear in summary');
    assert.ok(!md6.includes(escapeMarkdown(figmaSecret)), 'Escaped FIGMA_TOKEN must not appear in summary');
    assert.ok(md6.includes('**Verdict: ERROR**'));
    assert.ok(md6.includes(escapeMarkdown('[REDACTED]')));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
