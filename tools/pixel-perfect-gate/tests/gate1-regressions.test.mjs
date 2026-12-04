/**
 * Gate 1 regression suite: false positives and their must-still-fail counterparts.
 * Each tests/gate1/*.cases.mjs module registers its own node:test cases on import,
 * so a new Gate 1 rule can add its cases without editing this file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const casesDir = path.join(import.meta.dirname, 'gate1');
const files = fs
  .readdirSync(casesDir)
  .filter((name) => name.endsWith('.cases.mjs'))
  .sort();
if (files.length === 0) throw new Error(`No *.cases.mjs files in ${casesDir}`);
for (const name of files) {
  await import(pathToFileURL(path.join(casesDir, name)).href);
}
