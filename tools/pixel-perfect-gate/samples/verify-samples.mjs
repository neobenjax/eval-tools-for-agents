#!/usr/bin/env node
/**
 * Serves each sample's output/ directory on localhost (ports 4311-4317)
 * and runs pixel-gate CLI checks across all 7 samples.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(__dirname, '../bin/pixel-gate.mjs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function startStaticServer(rootDir, port) {
  const resolvedRoot = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let relPath;
    try {
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    const filePath = path.resolve(resolvedRoot, `.${relPath}`);
    const rel = path.relative(resolvedRoot, filePath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    let target = filePath;
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }
    if (!fs.existsSync(target)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function runPixelGate(cwd, args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8', timeout: 60_000 }, (err, stdout) => {
      let report = null;
      try {
        report = JSON.parse(String(stdout || ''));
      } catch {
        report = { passed: false, error: { message: err?.message || 'Invalid JSON output' } };
      }
      resolve({ exitCode: err ? (err.code ?? 1) : 0, report });
    });
  });
}

const SAMPLES = [
  {
    name: '01-landing-page-png-to-html',
    port: 4311,
    checks: [
      { label: 'config (pixel)', args: ['--config', 'pixel-gate.config.json', '--iteration', '1'] },
      { label: 'gate3-static', args: ['--url', 'http://127.0.0.1:4311/', '--gate3-static'] },
      { label: 'scenario: cta-and-pricing-toggle', args: ['--config', 'pixel-gate.config.json', '--scenario', 'cta-and-pricing-toggle', '--iteration', '1'] },
    ],
  },
  {
    name: '02-wireframe-to-html',
    port: 4312,
    checks: [
      { label: 'wireframe mode', args: ['--url', 'http://127.0.0.1:4312/', '--ref', 'reference/home/desktop.png', '--mode', 'wireframe', '--iteration', '1'] },
    ],
  },
  {
    name: '03-html-prototype-to-pwa',
    port: 4313,
    checks: [
      { label: 'config (desktop+mobile)', args: ['--config', 'pixel-gate.config.json', '--iteration', '1'] },
      { label: 'gate3-static', args: ['--url', 'http://127.0.0.1:4313/', '--gate3-static'] },
      { label: 'scenario: task-add-and-filter', args: ['--config', 'pixel-gate.config.json', '--scenario', 'task-add-and-filter', '--iteration', '1'] },
    ],
  },
  {
    name: '04-html-prototype-to-wordpress',
    port: 4314,
    checks: [
      { label: 'config (routes[0].selector=main)', args: ['--config', 'pixel-gate.config.json', '--iteration', '1'] },
      { label: 'scenario: faq-accordion', args: ['--config', 'pixel-gate.config.json', '--scenario', 'faq-accordion', '--iteration', '1'] },
    ],
  },
  {
    name: '05-figma-2x-design-export',
    port: 4315,
    checks: [
      { label: 'config (@2x dpr=2)', args: ['--config', 'pixel-gate.config.json', '--dpr', '2', '--iteration', '1'] },
      { label: 'scenario: newsletter-signup', args: ['--config', 'pixel-gate.config.json', '--scenario', 'newsletter-signup', '--iteration', '1'] },
    ],
  },
  {
    name: '06-screenshot-to-site',
    port: 4316,
    checks: [
      { label: 'wireframe + landmarks', args: ['--url', 'http://127.0.0.1:4316/', '--ref', 'reference/home/desktop.png', '--mode', 'wireframe', '--iteration', '1'] },
      { label: 'pixel + mask', args: ['--config', 'pixel-gate.config.json', '--iteration', '1'] },
    ],
  },
  {
    name: '07-live-url-clone',
    port: 4317,
    checks: [
      { label: 'config (masked live clone)', args: ['--config', 'pixel-gate.config.json', '--iteration', '1'] },
      { label: 'scenario: search-and-checkout', args: ['--config', 'pixel-gate.config.json', '--scenario', 'search-and-checkout', '--iteration', '1'] },
    ],
  },
];

let allPassed = true;
for (const sample of SAMPLES) {
  const sampleDir = path.join(__dirname, sample.name);
  const outputDir = path.join(sampleDir, 'output');
  const server = await startStaticServer(outputDir, sample.port);
  try {
    for (const check of sample.checks) {
      const { exitCode, report } = await runPixelGate(sampleDir, check.args);
      const ok = exitCode === 0 && report?.passed === true;
      if (!ok) allPassed = false;
      const status = ok ? 'PASS' : 'FAIL';
      const mismatch = report?.gates?.gate2?.mismatchPct ?? '-';
      console.log(`[${status}] ${sample.name} (${check.label}) | exit=${exitCode} | mismatchPct=${mismatch}`);
      if (!ok) {
        console.error('  Findings:', JSON.stringify(report?.findings || report?.error, null, 2));
      }
    }
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(path.join(sampleDir, '.visual-eval'), { recursive: true, force: true });
  }
}

if (!allPassed) {
  process.exitCode = 1;
} else {
  console.log('\nAll 7 sample workflows passed pixel-gate!');
}
