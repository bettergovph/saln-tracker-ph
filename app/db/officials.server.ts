import { asc, eq, and, inArray, or } from 'drizzle-orm';
import { connectArchive, readOnlyArchive } from './client.server';
import { asset, liability, official, position, saln } from './schema';

export type SalnEntry = {
  year: number; total_assets: number | null; total_liabilities: number | null; net_worth: number | null;
  date_filed: string | null; status: string | null; source_url: string | null; source_description: string | null;
  assets: { description: string | null; value: number | null; source: string | null }[];
  liabilities: { creditor: string | null; nature: string | null; balance: number | null }[];
};
export type Official = {
  id: string; slug: string; name: string; position: string | null; agency: string | null;
  status: string | null; term_start: string | null; term_end: string | null; saln_records: SalnEntry[];
};
export type OfficialsData = { profiles: Official[] };
/** What a card on Home shows. A full Official fits it too. */
export type ListedOfficial = Omit<Official, 'saln_records'> & { saln_records: Pick<SalnEntry, 'year' | 'total_assets' | 'total_liabilities' | 'net_worth'>[] };

/** Reads every official, or only those whose ID or slug is in `keys`. Null means no match, or no official tables to read. */
export async function readOfficials(keys?: string[]): Promise<OfficialsData | null> {
  if (process.env.ARCHIVE_ENVIRONMENT === 'preview' && process.env.ARCHIVE_ADAPTER === 'local') {
    const { default: saved } = await import('../../data/preview/officials.json');
    const profiles: Official[] = keys ? saved.profiles.filter(({ id, slug }) => keys.includes(id) || keys.includes(slug)) : saved.profiles;
    return profiles.length ? { profiles: structuredClone(profiles) } : null;
  }
  if (process.env.ARCHIVE_ENVIRONMENT === 'staging' && process.env.ARCHIVE_ADAPTER !== 'turso') return null;
  if ((process.env.ARCHIVE_ADAPTER ?? 'turso') !== 'turso' || !process.env.TURSO_DATABASE_URL) return null;
  const { client, db } = connectArchive({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  try {
    // An undefined filter reads the whole collection (about 700 rows).
    const wanted = keys && or(inArray(official.id, keys), inArray(official.slug, keys));
    const salnWanted = wanted && inArray(saln.officialId, db.select({ id: official.id }).from(official).where(wanted));
    const salnIds = salnWanted && db.select({ id: saln.id }).from(saln).where(salnWanted);
    // One batch is one round trip to the hosted database, and one consistent view of it.
    const [officials, salnRows, assetRows, liabilityRows] = await readOnlyArchive(db).batch([
      db.select().from(official).leftJoin(position, and(eq(position.officialId, official.id), eq(position.isLatest, true))).where(wanted).orderBy(asc(official.id)),
      db.select().from(saln).where(salnWanted).orderBy(asc(saln.officialId), asc(saln.ordinal)),
      db.select().from(asset).where(salnIds && inArray(asset.salnId, salnIds)).orderBy(asc(asset.salnId), asc(asset.ordinal)),
      db.select().from(liability).where(salnIds && inArray(liability.salnId, salnIds)).orderBy(asc(liability.salnId), asc(liability.ordinal)),
    ]);
    // A database with only reviewed records shows the Reviewed Archive.
    if (!officials.length) return null;
    const salns = Map.groupBy(salnRows, row => row.officialId);
    const assets = Map.groupBy(assetRows, row => row.salnId);
    const liabilities = Map.groupBy(liabilityRows, row => row.salnId);
    return { profiles: officials.map(({ official: { id, slug, name, status }, position: latest }) => ({
      id, slug, name, position: latest && (status === 'inactive' ? `Former ${latest.title}` : latest.title), agency: latest?.agency ?? null,
      status, term_start: latest?.termStart ?? null, term_end: latest?.termEnd ?? null,
      saln_records: (salns.get(id) ?? []).map(row => ({
        year: row.year, total_assets: row.totalAssets, total_liabilities: row.totalLiabilities, net_worth: row.netWorth,
        date_filed: row.dateFiled, status: row.status, source_url: row.sourceUrl, source_description: row.sourceDescription,
        assets: (assets.get(row.id) ?? []).map(({ description, value, source }) => ({ description, value, source })),
        liabilities: (liabilities.get(row.id) ?? []).map(({ creditor, nature, balance }) => ({ creditor, nature, balance })),
      })),
    })) };
  } finally { client.close(); }
}
