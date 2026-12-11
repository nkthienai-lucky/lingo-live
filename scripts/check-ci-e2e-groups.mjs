#!/usr/bin/env node
/* global console, process */
/**
 * Fails when an E2E spec is not covered by the WebKit groups of `.github/workflows/ci.yml`.
 * The WebKit projects are split into groups of spec files (by measured duration); a new spec that
 * nobody added to a group would silently never run in WebKit. Chromium projects run the whole suite.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
const specs = readdirSync(join(root, 'tests/e2e')).filter((f) => f.endsWith('.spec.ts'));

// Matrix lines look like: - { name: ..., project: webkit, ..., args: '<files>' }
const groups = [...ci.matchAll(/project:\s*(\S+),[^}]*args:\s*'([^']*)'/g)].map((m) => ({
  project: m[1],
  files: new Set([...m[2].matchAll(/tests\/e2e\/(\S+\.spec\.ts)/g)].map((x) => x[1])),
}));

const problems = [];
for (const project of ['webkit', 'mobile-webkit']) {
  const covered = new Set(groups.filter((g) => g.project === project).flatMap((g) => [...g.files]));
  // `mobile-webkit` only matches the `ux-v2-*` and `ux-v15-*` specs (playwright.config.ts `testMatch`).
  const expected =
    project === 'mobile-webkit' ? specs.filter((f) => /^ux-v(2|15)-/.test(f)) : specs;
  for (const spec of expected) {
    if (!covered.has(spec)) problems.push(`${project}: ${spec} is in no group of ci.yml`);
  }
  for (const file of covered) {
    if (!specs.includes(file))
      problems.push(`${project}: ci.yml lists ${file}, which does not exist`);
  }
  const counts = new Map();
  for (const g of groups.filter((x) => x.project === project)) {
    for (const f of g.files) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  for (const [f, n] of counts) if (n > 1) problems.push(`${project}: ${f} is in ${n} groups`);
}

if (problems.length > 0) {
  console.error(`[check-ci-e2e-groups] FAIL\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(
  `[check-ci-e2e-groups] OK: every E2E spec is in exactly one WebKit group (${specs.length} specs).`,
);
