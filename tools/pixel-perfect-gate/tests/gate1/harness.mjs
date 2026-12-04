/**
 * Shared helpers for tests/gate1/*.cases.mjs.
 * auditHtml() runs the real Gate 1 DOM audit on an inline page.
 * startServer() serves tests/gate1/fixtures so the CLI can be run end to end.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runLayoutAudit } from '../../src/layout-audit.mjs';

const execFileAsync = promisify(execFile);
export const pkgRoot = path.resolve(import.meta.dirname, '..', '..');
export const fixturesDir = path.join(import.meta.dirname, 'fixtures');
const cliPath = path.join(pkgRoot, 'bin', 'pixel-gate.mjs');

const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

export async function startServer(dir = fixturesDir) {
  const server = http.createServer((req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    const filePath = path.join(dir, clean.replace(/^\/+/, ''));
    if (!filePath.startsWith(dir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export async function auditHtml(browser, html, viewport = { width: 480, height: 400 }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    const { issues } = await runLayoutAudit(page);
    return issues;
  } finally {
    await page.close();
  }
}

export async function auditUrl(browser, url, viewport = { width: 480, height: 400 }) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  try {
    await page.goto(url, { waitUntil: 'networkidle' });
    const { issues } = await runLayoutAudit(page);
    return issues;
  } finally {
    await page.close();
  }
}

export async function runGate(args, outName = 'run') {
  const out = path.join('.visual-eval', 'gate1-regressions', outName);
  try {
    const { stdout } = await execFileAsync(process.execPath, [cliPath, ...args, '--out', out], {
      encoding: 'utf8',
      cwd: pkgRoot,
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    return { code: err.code ?? 1, json: JSON.parse(err.stdout || '{}') };
  }
}

export function findingIds(json) {
  return (json.findings || []).map((f) => f.id);
}
