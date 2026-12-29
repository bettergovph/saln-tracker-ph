import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { UNSAFE_decodeViaTurboStream as decode } from 'react-router';
import type { ListedOfficial, Official } from '../app/db/officials.server';

// Saves what the live pages already send to every visitor, so it needs no credentials. Home lists the officials and each profile page has the full entries.
async function pageData(path: string, route: string) {
  const response = await fetch(`https://saln.bettergov.ph${path}`, { signal: AbortSignal.timeout(60_000) });
  assert.equal(response.status, 200, path);
  const { value } = await decode(response.body!, globalThis);
  return (await value as Record<string, { data: unknown }>)[route].data;
}

const capturedAt = new Date().toISOString();
const { records } = await pageData('/_root.data', 'routes/home') as { records: unknown };
const { officials } = await records as { officials: { profiles: ListedOfficial[] } | null };
assert.ok(officials?.profiles.length, 'The live site sent no officials');
const profiles: Official[] = [];
for (const { id, name, saln_records } of officials.profiles) {
  const { official } = await pageData(`/official/${encodeURIComponent(id)}.data`, 'routes/official.$slug') as { official?: Official };
  assert.ok(official?.id === id && official.saln_records.length === saln_records.length && official.saln_records.every(entry => entry.assets && entry.liabilities), `${name}: the profile page does not match Home`);
  profiles.push(official);
}
await writeFile('data/preview/officials.json', JSON.stringify({ capturedAt, profiles }, null, 2) + '\n');
console.log(`Saved ${profiles.length} officials and ${profiles.reduce((sum, item) => sum + item.saln_records.length, 0)} SALN entries`);
