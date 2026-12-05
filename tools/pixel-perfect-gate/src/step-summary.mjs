import fs from 'node:fs';

const MAX_CELL_CHARS = 200;
const MAX_TABLE_ROWS = 200;
const ESCAPE_RE = /[\\`*_[\]{}()<>#+!|~&@]/g;
const SERVER_RE = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const RUN_ID_RE = /^\d+$/;

function applyRedact(redact, text) {
  const s = String(text ?? '');
  if (typeof redact !== 'function') return s;
  try {
    return String(redact(s) ?? '');
  } catch {
    return s;
  }
}

/**
 * Escape text for safe inclusion inside a GitHub-flavored Markdown table cell.
 * Collapses CR/LF/tabs to a single space, truncates to 200 code points with an ellipsis,
 * backslash-escapes Markdown/HTML special characters (including @), and neutralizes
 * GFM autolinks (:// and www.).
 */
export function escapeMarkdown(text) {
  let s = String(text ?? '').replace(/[\r\n\t]+/g, ' ');
  const chars = Array.from(s);
  if (chars.length > MAX_CELL_CHARS) {
    s = `${chars.slice(0, MAX_CELL_CHARS - 1).join('')}…`;
  }
  return s
    .replace(ESCAPE_RE, '\\$&')
    .replace(/:\/\//g, '\\://')
    .replace(/www\./gi, (m) => `${m.slice(0, 3)}\\.`);
}

function formatPct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a';
  const trimmed = value.toFixed(4).replace(/\.?0+$/, '');
  return `${trimmed === '-0' ? '0' : trimmed}%`;
}

function gateStatus(gate) {
  if (!gate || typeof gate !== 'object' || gate.skipped === true) return 'skipped';
  return gate.passed ? 'pass' : 'fail';
}

function buildArtifactsLine(env) {
  const suffix =
    'Diff images are written under `.visual-eval/<route>-<viewport>/` (upload that folder with actions/upload-artifact to see it at that link).';
  const server = env?.GITHUB_SERVER_URL;
  const repo = env?.GITHUB_REPOSITORY;
  const runId = env?.GITHUB_RUN_ID;
  if (
    typeof server === 'string' &&
    typeof repo === 'string' &&
    typeof runId === 'string' &&
    SERVER_RE.test(server) &&
    REPO_RE.test(repo) &&
    RUN_ID_RE.test(runId)
  ) {
    return `[Run artifacts](${server}/${repo}/actions/runs/${runId}#artifacts) — ${suffix}`;
  }
  return suffix;
}

/**
 * Build a GitHub Actions job summary in Markdown from a Section 6 report object.
 * Pure function (no I/O). Never throws on malformed input.
 */
export function buildStepSummary({
  report,
  missingReferences = [],
  single = null,
  env = process.env,
  redact = (s) => s,
} = {}) {
  const safeReport = report && typeof report === 'object' ? report : {};
  const gates = safeReport.gates && typeof safeReport.gates === 'object' ? safeReport.gates : {};
  const gate1 = gates.gate1;
  const gate2 = gates.gate2;
  const gate3 = gates.gate3;
  const cell = (t) => escapeMarkdown(applyRedact(redact, String(t ?? '')));

  const rows = [];
  const checks = Array.isArray(gate2?.checks) ? gate2.checks : [];

  for (const check of checks) {
    if (!check || typeof check !== 'object') continue;
    const capture = cell(`${check.route ?? ''} / ${check.viewport ?? ''}`);
    const diff = formatPct(check.mismatchPct);
    const hasThreshold = typeof check.thresholdPct === 'number' && Number.isFinite(check.thresholdPct);
    const limitNum = hasThreshold ? Number((100 - check.thresholdPct).toFixed(4)) : null;
    const limit = limitNum !== null ? formatPct(limitNum) : 'n/a';
    const isAdvisory = check.tier === 'B' || check.tier === 'C';
    const blocking = isAdvisory ? 'no (advisory)' : 'yes';

    let result;
    if (isAdvisory) {
      const overLimit =
        typeof check.mismatchPct === 'number' &&
        Number.isFinite(check.mismatchPct) &&
        limitNum !== null &&
        check.mismatchPct > limitNum;
      result = overLimit ? 'over limit (advisory)' : check.passed === false ? 'fail' : 'pass';
    } else {
      result = check.passed ? 'pass' : 'fail';
    }

    rows.push({ capture, diff, limit, blocking, result });
  }

  if (Array.isArray(missingReferences)) {
    for (const ref of missingReferences) {
      if (!ref || typeof ref !== 'object') continue;
      rows.push({
        capture: cell(`${ref.route ?? ''} / ${ref.viewport ?? ''}`),
        diff: 'n/a',
        limit: 'n/a',
        blocking: 'yes',
        result: 'missing-reference',
      });
    }
  }

  if (checks.length === 0 && single && typeof single === 'object' && gate2 && typeof gate2 === 'object' && gate2.skipped !== true) {
    rows.push({
      capture: cell(single.name ?? 'url'),
      diff: formatPct(gate2.mismatchPct),
      limit: formatPct(single.maxDiff),
      blocking: 'yes',
      result: gate2.passed ? 'pass' : 'fail',
    });
  }

  const errObj = safeReport.error;
  let verdictLine;
  if (errObj) {
    const errMsg = typeof errObj === 'object' && errObj !== null && 'message' in errObj
      ? errObj.message
      : String(errObj);
    verdictLine = `**Verdict: ERROR** - ${cell(errMsg)}`;
  } else if (safeReport.passed === true) {
    verdictLine = '**Verdict: PASS**';
  } else {
    const failFindingsCount = Array.isArray(safeReport.findings)
      ? safeReport.findings.filter((f) => f && f.severity === 'fail').length
      : 0;
    const failedRowsCount = rows.filter((r) => r.result === 'fail' || r.result === 'missing-reference').length;
    const blockingFailures = failFindingsCount > 0 ? failFindingsCount : failedRowsCount;
    verdictLine = `**Verdict: FAIL** (${blockingFailures} blocking failure(s))`;
  }

  const gateStatusLine = `Gate 1: ${gateStatus(gate1)} | Gate 2: ${gateStatus(gate2)} | Gate 3: ${gateStatus(gate3)}`;

  const lines = ['## Pixel gate', '', verdictLine, '', gateStatusLine, ''];

  if (rows.length === 0) {
    lines.push('No visual captures were compared.');
  } else {
    lines.push('| Capture | Diff | Limit | Blocking | Result |');
    lines.push('| --- | --- | --- | --- | --- |');
    const shown = rows.slice(0, MAX_TABLE_ROWS);
    for (const row of shown) {
      lines.push(`| ${row.capture} | ${row.diff} | ${row.limit} | ${row.blocking} | ${row.result} |`);
    }
    const hidden = rows.length - shown.length;
    if (hidden > 0) {
      lines.push('');
      lines.push(`... ${hidden} more rows not shown`);
    }
  }

  lines.push('');
  lines.push(buildArtifactsLine(env));

  return lines.join('\n');
}

/**
 * Append the Markdown job summary to GITHUB_STEP_SUMMARY when enabled and configured.
 * Never throws and never alters exit code or stdout. Returns true if written, false otherwise.
 */
export function writeStepSummary({
  report,
  missingReferences = [],
  single = null,
  env = process.env,
  fsImpl = fs,
  log = () => {},
  enabled = true,
  redact = (s) => s,
} = {}) {
  try {
    if (!enabled) return false;

    const optOut = env?.PIXEL_GATE_STEP_SUMMARY;
    if (typeof optOut === 'string') {
      const norm = optOut.trim().toLowerCase();
      if (norm === '0' || norm === 'false') return false;
    }

    const summaryPath = env?.GITHUB_STEP_SUMMARY;
    if (typeof summaryPath !== 'string' || !summaryPath.trim()) return false;

    const rawMarkdown = buildStepSummary({ report, missingReferences, single, env, redact });
    const markdown = applyRedact(redact, rawMarkdown);
    fsImpl.appendFileSync(summaryPath, `\n${markdown}\n`, 'utf8');
    return true;
  } catch (err) {
    try {
      if (typeof log === 'function') {
        log(err?.message || String(err));
      }
    } catch {}
    return false;
  }
}
