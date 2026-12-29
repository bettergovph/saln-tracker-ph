import { createHash } from 'node:crypto';
import type { Client } from '@libsql/client';
import { canonicalJson } from '../app/db/canonical';
import type { ArchiveDatabase } from '../app/db/client.server';
import type { ListedOfficial, Official, SalnEntry } from '../app/db/officials.server';
import { asset, liability, official, position, saln } from '../app/db/schema';

type StoredProfile = Partial<Omit<Official, 'saln_records'>> & { id: string; name: string; saln_records?: (Partial<SalnEntry> & { year: number })[] };

/** Give each plain value the type label that the saved Firebase copy used. */
function labeled(value: unknown): unknown {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) return { type: 'array', values: value.map(labeled) };
  if (typeof value === 'object') return { type: 'map', fields: Object.fromEntries(Object.entries(value).map(([key, child]) => [key, labeled(child)])) };
  return { type: typeof value, value };
}

/** One profile as the saved Firebase copy stored it. */
export const savedProfile = (id: string, data: object) => ({ id, path: `officials/${id}`, data: labeled(data) });

/** Save one capture where data/changes/0001-copy.sql reads it. No current code creates this table. */
export async function storeCapture(client: Client, documents: unknown[], capturedAt: string) {
  await client.execute('CREATE TABLE IF NOT EXISTS legacy_firestore_captures (data_sha256 TEXT PRIMARY KEY, captured_at TEXT, documents_json TEXT)');
  const json = canonicalJson(documents);
  await client.execute({ sql: 'INSERT INTO legacy_firestore_captures VALUES (?, ?, ?)', args: [createHash('sha256').update(json).digest('hex'), capturedAt, json] });
}

/** What Home should send for a profile: every value its card shows, unchanged, and nothing else from each entry. */
export const listed = (profile: Official): ListedOfficial => ({
  ...profile, saln_records: profile.saln_records.map(({ year, total_assets, total_liabilities, net_worth }) => ({ year, total_assets, total_liabilities, net_worth })),
});

/** Store profiles in the migrated tables the way the site reads them back. */
export async function storeOfficials(db: ArchiveDatabase, profiles: StoredProfile[]) {
  for (const { id, slug = id, name, status, position: title, agency, term_start, term_end, saln_records = [] } of profiles) {
    await db.insert(official).values({ id, slug, name, status: status as 'active' | 'inactive' | null });
    if (title) await db.insert(position).values({ officialId: id, title: status === 'inactive' ? title.replace(/^Former /, '') : title, agency, termStart: term_start, termEnd: term_end, isLatest: true });
    for (const [index, row] of saln_records.entries()) {
      const [{ salnId }] = await db.insert(saln).values({
        officialId: id, ordinal: index + 1, year: row.year, totalAssets: row.total_assets, totalLiabilities: row.total_liabilities, netWorth: row.net_worth,
        dateFiled: row.date_filed, status: row.status, sourceUrl: row.source_url, sourceDescription: row.source_description,
      }).returning({ salnId: saln.id });
      for (const [item, values] of (row.assets ?? []).entries()) await db.insert(asset).values({ salnId, ordinal: item + 1, ...values });
      for (const [item, values] of (row.liabilities ?? []).entries()) await db.insert(liability).values({ salnId, ordinal: item + 1, ...values });
    }
  }
}
