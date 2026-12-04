#!/usr/bin/env node
/**
 * Transitions Linear issues explicitly linked to a pull request.
 * Called by .github/workflows/linear-sync.yml with PR_TITLE, PR_BRANCH,
 * PR_BODY, PR_ACTION, PR_MERGED, and LINEAR_API_KEY in the environment.
 *
 * Explicit-link rule: a key is moved only when it appears in the PR title,
 * in the head branch name, or in the PR body immediately after a GitHub
 * closing keyword (close/closes/closed, fix/fixes/fixed, resolve/resolves/
 * resolved, with optional colon). Bare body mentions are ignored.
 *
 * Trusted-base checkout: because the workflow holds LINEAR_API_KEY, it checks
 * out the PR base commit (`github.event.pull_request.base.sha`) with
 * `persist-credentials: false` so untrusted PR code never runs with the secret.
 *
 * GitHub Actions rejects the `secrets` context in `if:` conditions, so the
 * workflow passes LINEAR_API_KEY via step `env` and this script exits 0
 * without calling Linear when the key is missing (e.g. fork PRs).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ISSUE_KEY_RE = /\b(SIDE-\d+)\b/gi;
// Match GitHub auto-close keywords followed by an optional colon and horizontal whitespace.
// Bare mentions in the PR body (e.g. "Related to ...") intentionally do not match.
const CLOSING_KEY_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+(SIDE-\d+)\b/gi;

const syncScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'sync-linear.mjs');

function defaultRun(args) {
  execFileSync(process.execPath, [syncScript, ...args], { stdio: 'inherit' });
}

export function planMoves({ title, branch, body, action, merged } = {}) {
  let state = null;
  if (action === 'opened' || action === 'reopened') {
    state = 'In Review';
  } else if (action === 'closed' && String(merged) === 'true') {
    state = 'Approved';
  }
  if (!state) return null;

  const found = new Set();
  for (const text of [title, branch]) {
    if (typeof text !== 'string') continue;
    for (const m of text.matchAll(ISSUE_KEY_RE)) {
      found.add(m[1].toUpperCase());
    }
  }
  if (typeof body === 'string') {
    for (const m of body.matchAll(CLOSING_KEY_RE)) {
      found.add(m[1].toUpperCase());
    }
  }

  const keys = [...found];
  if (keys.length === 0) return null;

  return { state, keys };
}

export function main({ env = process.env, run = defaultRun, log = console.log } = {}) {
  if (!env.LINEAR_API_KEY?.trim()) {
    log('LINEAR_API_KEY is not set; skipping Linear stage sync.');
    return;
  }

  const plan = planMoves({
    title: env.PR_TITLE,
    branch: env.PR_BRANCH,
    body: env.PR_BODY,
    action: env.PR_ACTION,
    merged: env.PR_MERGED,
  });
  if (!plan) {
    log('Nothing to move.');
    return;
  }

  for (const key of plan.keys) {
    log(`Moving ${key} -> ${plan.state}`);
    try {
      run(['--move', key, plan.state]);
    } catch (err) {
      // Log only the short first line of the error message so secrets are never
      // echoed, and continue transitioning any remaining keys.
      const raw = err instanceof Error && err.message ? err.message : String(err);
      const msg = raw.split(/\r?\n/)[0];
      log(`::warning::Could not move ${key}: ${msg}`);
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
