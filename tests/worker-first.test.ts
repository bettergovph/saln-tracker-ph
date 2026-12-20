import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Workers static assets cannot hold files over 25 MiB. The build splits those PDFs and the Worker serves them.
const limit = 25 * 1024 * 1024;

function pdfsOverLimit(dir: string, url = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? pdfsOverLimit(join(dir, entry.name), `${url}/${entry.name}`)
      : entry.name.endsWith('.pdf') && statSync(join(dir, entry.name)).size > limit ? [`${url}/${entry.name}`] : []);
}

test('no run_worker_first exclusion hides a PDF that only the Worker can serve', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'));
  const rules: string[] = config.assets.run_worker_first;
  assert.ok(Array.isArray(rules) && rules.includes('/*'), 'Pages must run the Worker first');
  const oversized = pdfsOverLimit('public');
  assert.ok(oversized.length > 0, 'expected the oversized PDFs the Worker serves');
  for (const path of oversized) {
    const hiding = rules.filter(rule => rule.startsWith('!') && rule.endsWith('/*') && path.startsWith(rule.slice(1, -1)));
    assert.deepEqual(hiding, [], `${path} is over 25 MiB, but ${hiding.join(', ')} would send its requests to the assets, which do not have it`);
  }
});
