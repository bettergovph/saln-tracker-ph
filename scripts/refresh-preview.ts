import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { UNSAFE_decodeViaTurboStream as decode } from 'react-router';
import type { Official } from '../app/db/officials.server';

// Saves what the live Home page already sends to every visitor, so it needs no credentials.
const response = await fetch('https://saln.bettergov.ph/_root.data', { signal: AbortSignal.timeout(60_000) });
assert.equal(response.status, 200);
const capturedAt = new Date().toISOString();
const { value } = await decode(response.body!, globalThis);
const { records } = (await value as Record<string, { data: { records: unknown } }>)['routes/home'].data;
const { officials } = await records as { officials: { profiles: Official[] } | null };
assert.ok(officials?.profiles.length, 'The live site sent no officials');
await writeFile('data/preview/officials.json', JSON.stringify({ capturedAt, profiles: officials.profiles }, null, 2) + '\n');
console.log(`Saved ${officials.profiles.length} officials and ${officials.profiles.reduce((sum, item) => sum + item.saln_records.length, 0)} SALN entries`);
