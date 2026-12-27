import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runWorkerFirst } from '../cloudflare/worker-first';

test('the Worker runs first for pages and skips static folders, but not the folder with oversized PDFs', () => {
  const rules = runWorkerFirst();
  assert.ok(rules.includes('/*') && rules.includes('!/assets/*') && rules.includes('!/officials/*'));
  assert.ok(rules.includes('!/saln/acosta/*'));
  assert.ok(rules.includes('!/favicon*') && rules.includes('!/bettergov-logo-*'));
  assert.ok(rules.length <= 100, 'Cloudflare accepts at most 100 rules');
  assert.ok(!rules.some(rule => rule.includes('rodrigo-duterte')), 'its 2016 and 2019 PDFs are over 25 MiB, so only the Worker can serve them');
});

test('a new folder is excluded unless it holds a PDF over 25 MiB', () => {
  const root = mkdtempSync(join(tmpdir(), 'saln-'));
  for (const folder of ['small', 'big']) mkdirSync(join(root, folder));
  writeFileSync(join(root, 'small', 'a.pdf'), 'x');
  const big = join(root, 'big', 'b.pdf');
  writeFileSync(big, '');
  truncateSync(big, 26 * 1024 * 1024);
  assert.deepEqual(runWorkerFirst(root).filter(rule => rule.startsWith('!/saln/')), ['!/saln/small/*']);
});
