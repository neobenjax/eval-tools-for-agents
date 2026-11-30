/**
 * Optional Claude Code harness support (not a milestone acceptance criterion).
 *
 * `scripts/install.mjs --claude-code` links the skill into `~/.claude/skills/pixel-perfect-gate`,
 * which is where Claude Code loads personal skills from (symlinked / junctioned skill
 * directories are supported). Without the flag the installer behaves exactly as before and
 * touches only the three required v1 harness destinations (M2-AC-31).
 *
 * `scripts/harness-smoke.mjs --harness claude-code` checks that link. `--harness all` stays the
 * three required v1 harnesses (M2-AC-35).
 *
 * Every test uses a throwaway --home and --bin-dir; the real profile is never touched.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const installer = path.join(pkgRoot, 'scripts', 'install.mjs');
const smoke = path.join(pkgRoot, 'scripts', 'harness-smoke.mjs');
const skillDir = path.join(pkgRoot, 'skills', 'pixel-perfect-gate');
const REQUIRED = ['antigravity-desktop', 'antigravity-cli', 'cursor'];

function tmp(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `pixel-gate-cc-${label}-`));
}

function run(script, args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    json = null;
  }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

function install(home, extra = []) {
  const binDir = tmp('bin');
  return run(installer, ['--home', home, '--bin-dir', binDir, '--skip-chromium', ...extra]);
}

const claudeDest = (home) => path.join(home, '.claude', 'skills', 'pixel-perfect-gate');
const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};

test('default install does not touch ~/.claude (Claude Code is opt-in)', () => {
  const home = tmp('default');
  const r = install(home);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(home, '.claude')), false, 'no ~/.claude without --claude-code');
  assert.deepEqual(
    r.json.actions.filter((a) => a.type === 'link-skill').map((a) => a.agent),
    REQUIRED,
    'default plan links exactly the three required harnesses'
  );
});

test('--claude-code links the skill into ~/.claude/skills/pixel-perfect-gate', () => {
  const home = tmp('cc');
  const r = install(home, ['--claude-code']);
  assert.equal(r.code, 0, r.stderr);
  const dest = claudeDest(home);
  assert.ok(fs.lstatSync(dest).isSymbolicLink(), 'the Claude Code skill is a link (symlink on Unix, junction on Windows), not a copy');
  assert.equal(real(dest), real(skillDir), 'the link resolves to the package skill directory');
  const skill = fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\r?\n[\s\S]*?\bname: pixel-perfect-gate\b[\s\S]*?\bdescription: \S[\s\S]*?\r?\n---/, 'SKILL.md frontmatter starts on line 1 with name and description');
  for (const parts of [['.gemini', 'config', 'skills'], ['.gemini', 'antigravity-cli', 'skills'], ['.cursor', 'skills']]) {
    assert.ok(fs.existsSync(path.join(home, ...parts, 'pixel-perfect-gate', 'SKILL.md')), `${parts.join('/')} is still linked`);
  }
  assert.deepEqual(
    r.json.actions.filter((a) => a.type === 'link-skill').map((a) => a.agent),
    [...REQUIRED, 'claude-code'],
    'the reported plan names the claude-code link'
  );
});

test('--claude-code --dry-run plans the link and writes nothing', () => {
  const home = tmp('dry');
  const r = install(home, ['--claude-code', '--dry-run']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.json.dryRun, true);
  const link = r.json.actions.find((a) => a.agent === 'claude-code');
  assert.ok(link, 'dry-run plan includes the claude-code link');
  assert.equal(link.target, claudeDest(home));
  assert.deepEqual(fs.readdirSync(home), [], 'dry-run writes nothing under --home');
});

test('--claude-code is idempotent and leaves sibling skills alone', () => {
  const home = tmp('twice');
  const sibling = path.join(home, '.claude', 'skills', 'my-other-skill', 'SKILL.md');
  fs.mkdirSync(path.dirname(sibling), { recursive: true });
  fs.writeFileSync(sibling, 'keep me\n');
  assert.equal(install(home, ['--claude-code']).code, 0);
  assert.equal(install(home, ['--claude-code']).code, 0);
  const dest = claudeDest(home);
  assert.ok(fs.lstatSync(dest).isSymbolicLink(), 'still a link after two runs');
  assert.equal(real(dest), real(skillDir));
  assert.equal(real(path.join(dest, 'pixel-perfect-gate')), null, 'no link nested inside the skill directory');
  assert.deepEqual(fs.readdirSync(path.dirname(dest)).sort(), ['my-other-skill', 'pixel-perfect-gate']);
  assert.equal(fs.readFileSync(sibling, 'utf8'), 'keep me\n', 'a sibling Claude Code skill is untouched');
});

test('harness-smoke --harness claude-code passes after --claude-code install', () => {
  const home = tmp('smoke-ok');
  assert.equal(install(home, ['--claude-code']).code, 0);
  const r = run(smoke, ['--harness', 'claude-code', '--home', home]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.results.length, 1);
  assert.equal(r.json.results[0].harness, 'claude-code');
  assert.equal(r.json.results[0].skillListed, true);
  assert.equal(real(r.json.results[0].skillPath), real(skillDir));
});

test('break-it: harness-smoke --harness claude-code fails when the skill is not installed', () => {
  const home = tmp('smoke-missing');
  assert.equal(install(home).code, 0, 'default install (no --claude-code)');
  const r = run(smoke, ['--harness', 'claude-code', '--home', home]);
  assert.equal(r.code, 1, 'missing Claude Code skill fails the check');
  assert.equal(r.json.ok, false);
  assert.equal(r.json.results[0].skillListed, false);
});

test('break-it: --harness all stays the three required harnesses even when claude-code is installed', () => {
  const home = tmp('smoke-all');
  assert.equal(install(home, ['--claude-code']).code, 0);
  const r = run(smoke, ['--harness', 'all', '--home', home]);
  assert.equal(r.code, 0, r.stdout);
  assert.deepEqual(r.json.results.map((x) => x.harness).sort(), [...REQUIRED].sort(), 'claude-code is not added to "all"');
});

test('break-it: unknown and prototype-key harness names are still rejected', () => {
  const home = tmp('smoke-unknown');
  for (const name of ['claude', 'vscode', '__proto__', 'constructor']) {
    const r = run(smoke, ['--harness', name, '--home', home]);
    assert.equal(r.code, 1, `${name} is rejected`);
    assert.equal(r.json?.ok, false, `${name} prints { ok: false }`);
  }
});
