/**
 * Linear stage sync: the workflow must be valid (no `secrets` context in any `if:`),
 * must hand the key to the step through `env`, and the script must skip cleanly
 * when the key is missing (fork PRs, repos without the secret).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const workflowsDir = path.join(root, '.github', 'workflows');
const scriptPath = path.join(root, 'scripts', 'linear-sync-pr.mjs');
// Built at runtime so this file holds no literal issue keys.
const key = (n) => ['SIDE', String(n)].join('-');

test('no workflow uses the secrets context in an if: condition', () => {
  const offenders = [];
  for (const name of fs.readdirSync(workflowsDir).filter((f) => /\.ya?ml$/.test(f))) {
    const lines = fs.readFileSync(path.join(workflowsDir, name), 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/^\s*(-\s*)?if:/.test(line) && /\bsecrets\./.test(line)) offenders.push(`${name}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('linear-sync.yml passes LINEAR_API_KEY through step env and runs the script file', () => {
  const yml = fs.readFileSync(path.join(workflowsDir, 'linear-sync.yml'), 'utf8');
  assert.match(yml, /LINEAR_API_KEY:\s*\$\{\{\s*secrets\.LINEAR_API_KEY\s*\}\}/);
  assert.match(yml, /run:\s*node scripts\/linear-sync-pr\.mjs\s*$/m);
  assert.doesNotMatch(yml, /node -e/);
});

test('planMoves: opened and reopened move every key in the body to In Review, deduplicated', async () => {
  const { planMoves } = await import(pathToFileURL(scriptPath).href);
  const body = `Closes ${key(7)}. Also touches ${key(9).toLowerCase()} and ${key(7)} again.`;
  for (const action of ['opened', 'reopened']) {
    assert.deepEqual(planMoves({ body, action, merged: 'false' }), {
      state: 'In Review',
      keys: [key(7), key(9)],
    });
  }
});

test('planMoves: merged close moves to Approved; unmerged close, other actions, and no keys do nothing', async () => {
  const { planMoves } = await import(pathToFileURL(scriptPath).href);
  const body = `Closes ${key(12)}`;
  assert.deepEqual(planMoves({ body, action: 'closed', merged: 'true' }), { state: 'Approved', keys: [key(12)] });
  assert.equal(planMoves({ body, action: 'closed', merged: 'false' }), null);
  assert.equal(planMoves({ body, action: 'edited', merged: 'false' }), null);
  assert.equal(planMoves({ body: 'No keys here', action: 'opened', merged: 'false' }), null);
  assert.equal(planMoves({ body: undefined, action: 'opened', merged: 'false' }), null);
});

test('script exits 0 and skips without calling Linear when LINEAR_API_KEY is empty', () => {
  const env = { ...process.env, LINEAR_API_KEY: '', PR_BODY: `Closes ${key(3)}`, PR_ACTION: 'opened', PR_MERGED: 'false' };
  const out = execFileSync(process.execPath, [scriptPath], { cwd: root, env, encoding: 'utf8' });
  assert.match(out, /LINEAR_API_KEY is not set/);
  assert.doesNotMatch(out, /Moving/);
});

test('script with a key but nothing to move exits 0 without calling Linear', () => {
  const env = { ...process.env, LINEAR_API_KEY: 'dummy', PR_BODY: 'docs only', PR_ACTION: 'opened', PR_MERGED: 'false' };
  const out = execFileSync(process.execPath, [scriptPath], { cwd: root, env, encoding: 'utf8' });
  assert.match(out, /Nothing to move/);
});
