/**
 * Linear stage sync: the workflow must be valid (no `secrets` context in any `if:`),
 * must check out the trusted PR base commit with minimal permissions, must hand
 * PR metadata and the API key through step `env`, and the script must only move
 * explicitly linked issues while handling missing keys and per-key errors cleanly.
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

test('linear-sync.yml passes LINEAR_API_KEY and PR metadata through step env and runs the script file', () => {
  const yml = fs.readFileSync(path.join(workflowsDir, 'linear-sync.yml'), 'utf8');
  assert.match(yml, /LINEAR_API_KEY:\s*\$\{\{\s*secrets\.LINEAR_API_KEY\s*\}\}/);
  assert.match(yml, /PR_TITLE:\s*\$\{\{\s*github\.event\.pull_request\.title\s*\}\}/);
  assert.match(yml, /PR_BRANCH:\s*\$\{\{\s*github\.head_ref\s*\}\}/);
  assert.match(yml, /^\s*node scripts\/linear-sync-pr\.mjs\s*$/m);
  assert.match(yml, /::notice::/);
  assert.doesNotMatch(yml, /node -e/);
  // Secrets must only appear inside env assignments, never in run: or if:.
  const secretLines = yml.split(/\r?\n/).filter((line) => /\bsecrets\./.test(line));
  assert.ok(secretLines.length > 0);
  for (const line of secretLines) {
    assert.match(line, /^\s+[A-Z0-9_]+:\s*\$\{\{\s*secrets\.[A-Z0-9_]+\s*\}\}\s*$/);
  }
  // PR title and branch must not be interpolated into run:.
  const runIndex = yml.indexOf('run:');
  assert.ok(runIndex !== -1);
  const runBlock = yml.slice(runIndex);
  assert.doesNotMatch(runBlock, /github\.event\.pull_request\.title|github\.head_ref/);
});

test('linear-sync.yml checks out trusted base commit with read-only permissions and pull_request trigger', () => {
  const yml = fs.readFileSync(path.join(workflowsDir, 'linear-sync.yml'), 'utf8');
  assert.match(yml, /^on:\r?\n  pull_request:/m);
  assert.doesNotMatch(yml, /\bpull_request_target\b/);
  assert.match(yml, /^permissions:\r?\n  contents:\s*read\b/m);
  assert.match(
    yml,
    /uses:\s*actions\/checkout@v4\r?\n\s+with:[\s\S]*?ref:\s*\$\{\{\s*github\.event\.pull_request\.base\.sha\s*\}\}/,
  );
  assert.match(
    yml,
    /uses:\s*actions\/checkout@v4\r?\n\s+with:[\s\S]*?persist-credentials:\s*false\b/,
  );
  assert.doesNotMatch(yml, /ref:\s*.*github\.event\.pull_request\.head\./);
  assert.doesNotMatch(yml, /ref:\s*.*github\.head_ref/);
});

test('planMoves: opened and reopened move explicitly closed keys in body to In Review, deduplicated', async () => {
  const { planMoves } = await import(pathToFileURL(scriptPath).href);
  const body = `Closes ${key(7)}. Fixes ${key(9).toLowerCase()} and closes ${key(7)} again.`;
  for (const action of ['opened', 'reopened']) {
    assert.deepEqual(planMoves({ title: '', branch: '', body, action, merged: 'false' }), {
      state: 'In Review',
      keys: [key(7), key(9)],
    });
  }
});

test('planMoves: only explicit links count (title, branch, and GitHub closing keywords)', async () => {
  const { planMoves } = await import(pathToFileURL(scriptPath).href);
  const base = { title: '', branch: '', body: '', action: 'opened', merged: 'false' };

  // Bare body mention does not move.
  assert.equal(planMoves({ ...base, body: `Related to ${key(14)} and see ${key(15)}` }), null);

  // "Closes <key>" in body moves.
  assert.deepEqual(planMoves({ ...base, body: `Closes ${key(21)}` }), {
    state: 'In Review',
    keys: [key(21)],
  });

  // "Fixes: <key>" and "resolved <key>" move.
  assert.deepEqual(planMoves({ ...base, body: `Fixes: ${key(22)}\nresolved ${key(23).toLowerCase()}` }), {
    state: 'In Review',
    keys: [key(22), key(23)],
  });

  // Key in title moves.
  assert.deepEqual(planMoves({ ...base, title: `[${key(24)}] feat: add sync` }), {
    state: 'In Review',
    keys: [key(24)],
  });

  // Key in branch name moves (case-insensitive, lowercase with hyphen).
  assert.deepEqual(planMoves({ ...base, branch: `chore/${key(25).toLowerCase()}-foo` }), {
    state: 'In Review',
    keys: [key(25)],
  });

  // Keys across title, branch, and closing body are deduped.
  assert.deepEqual(
    planMoves({
      ...base,
      title: `Work on ${key(26)}`,
      branch: `feat/${key(26).toLowerCase()}-dedupe`,
      body: `Closes ${key(26)} and resolves: ${key(27)}`,
    }),
    {
      state: 'In Review',
      keys: [key(26), key(27)],
    },
  );

  // A bare mention next to a closing one only moves the closing one.
  assert.deepEqual(
    planMoves({ ...base, body: `Closes ${key(28)}. Related to ${key(29)} and see ${key(30)}.` }),
    {
      state: 'In Review',
      keys: [key(28)],
    },
  );
});

test('planMoves: merged close moves to Approved; unmerged close, other actions, and no keys do nothing', async () => {
  const { planMoves } = await import(pathToFileURL(scriptPath).href);
  const body = `Closes ${key(12)}`;
  assert.deepEqual(planMoves({ title: '', branch: '', body, action: 'closed', merged: 'true' }), {
    state: 'Approved',
    keys: [key(12)],
  });
  assert.equal(planMoves({ title: '', branch: '', body, action: 'closed', merged: 'false' }), null);
  assert.equal(planMoves({ title: '', branch: '', body, action: 'edited', merged: 'false' }), null);
  assert.equal(planMoves({ title: '', branch: '', body: 'No keys here', action: 'opened', merged: 'false' }), null);
  assert.equal(planMoves({ title: undefined, branch: undefined, body: undefined, action: 'opened', merged: 'false' }), null);
});

test('main: calls run with exact --move args per key for In Review and Approved', async () => {
  const { main } = await import(pathToFileURL(scriptPath).href);
  assert.equal(typeof main, 'function');

  const calls = [];
  const logs = [];
  main({
    env: {
      LINEAR_API_KEY: 'test-token',
      PR_TITLE: `[${key(41)}] feat: test`,
      PR_BRANCH: `feat/${key(42).toLowerCase()}-branch`,
      PR_BODY: `Closes ${key(43)}. Related to ${key(44)}.`,
      PR_ACTION: 'opened',
      PR_MERGED: 'false',
    },
    run: (args) => calls.push(args),
    log: (msg) => logs.push(msg),
  });

  assert.deepEqual(calls, [
    ['--move', key(41), 'In Review'],
    ['--move', key(42), 'In Review'],
    ['--move', key(43), 'In Review'],
  ]);

  const mergedCalls = [];
  main({
    env: {
      LINEAR_API_KEY: 'test-token',
      PR_TITLE: '',
      PR_BRANCH: '',
      PR_BODY: `Fixes: ${key(45)}`,
      PR_ACTION: 'closed',
      PR_MERGED: 'true',
    },
    run: (args) => mergedCalls.push(args),
    log: () => {},
  });

  assert.deepEqual(mergedCalls, [['--move', key(45), 'Approved']]);
});

test('main: a failing move warns and continues to the remaining keys without throwing', async () => {
  const { main } = await import(pathToFileURL(scriptPath).href);
  assert.equal(typeof main, 'function');

  const calls = [];
  const logs = [];
  assert.doesNotThrow(() => {
    main({
      env: {
        LINEAR_API_KEY: 'secret-should-not-leak',
        PR_TITLE: '',
        PR_BRANCH: '',
        PR_BODY: `Closes ${key(51)}\nResolves ${key(52)}`,
        PR_ACTION: 'opened',
        PR_MERGED: 'false',
      },
      run: (args) => {
        calls.push(args);
        if (args[1] === key(51)) {
          throw new Error('Linear API unreachable');
        }
      },
      log: (msg) => logs.push(msg),
    });
  });

  assert.deepEqual(calls, [
    ['--move', key(51), 'In Review'],
    ['--move', key(52), 'In Review'],
  ]);
  const warning = logs.find((line) => line.startsWith('::warning::'));
  assert.ok(warning, 'expected a ::warning:: log line');
  assert.match(warning, new RegExp(`Could not move ${key(51)}: Linear API unreachable`));
  assert.doesNotMatch(warning, /secret-should-not-leak/);
});

test('script exits 0 and skips without calling Linear when LINEAR_API_KEY is empty', () => {
  const env = {
    ...process.env,
    LINEAR_API_KEY: '',
    PR_TITLE: '',
    PR_BRANCH: '',
    PR_BODY: `Closes ${key(3)}`,
    PR_ACTION: 'opened',
    PR_MERGED: 'false',
  };
  const out = execFileSync(process.execPath, [scriptPath], { cwd: root, env, encoding: 'utf8' });
  assert.match(out, /LINEAR_API_KEY is not set/);
  assert.doesNotMatch(out, /Moving/);
});

test('script with a key but nothing to move exits 0 without calling Linear', () => {
  const env = {
    ...process.env,
    LINEAR_API_KEY: 'dummy',
    PR_TITLE: '',
    PR_BRANCH: '',
    PR_BODY: 'docs only',
    PR_ACTION: 'opened',
    PR_MERGED: 'false',
  };
  const out = execFileSync(process.execPath, [scriptPath], { cwd: root, env, encoding: 'utf8' });
  assert.match(out, /Nothing to move/);
});
