#!/usr/bin/env node
/**
 * Transitions Linear issues referenced in a pull request body.
 * Called by .github/workflows/linear-sync.yml with PR_BODY, PR_ACTION,
 * PR_MERGED, and LINEAR_API_KEY in the environment.
 *
 * GitHub Actions rejects the `secrets` context in `if:` conditions, so the
 * workflow passes LINEAR_API_KEY via step `env` and this script exits 0
 * without calling Linear when the key is missing (e.g. fork PRs).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

export function planMoves({ body, action, merged } = {}) {
  let state = null;
  if (action === 'opened' || action === 'reopened') {
    state = 'In Review';
  } else if (action === 'closed' && String(merged) === 'true') {
    state = 'Approved';
  }
  if (!state) return null;

  const text = typeof body === 'string' ? body : '';
  const keys = [...new Set([...text.matchAll(/\b(SIDE-\d+)\b/gi)].map((m) => m[1].toUpperCase()))];
  if (keys.length === 0) return null;

  return { state, keys };
}

function main() {
  if (!process.env.LINEAR_API_KEY?.trim()) {
    console.log('LINEAR_API_KEY is not set; skipping Linear stage sync.');
    return;
  }

  const plan = planMoves({
    body: process.env.PR_BODY,
    action: process.env.PR_ACTION,
    merged: process.env.PR_MERGED,
  });
  if (!plan) {
    console.log('Nothing to move.');
    return;
  }

  const syncScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'sync-linear.mjs');
  for (const key of plan.keys) {
    console.log(`Moving ${key} -> ${plan.state}`);
    execFileSync(process.execPath, [syncScript, '--move', key, plan.state], { stdio: 'inherit' });
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}
