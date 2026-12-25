import type { ArchiveDatabase } from '../app/db/client.server';
import type { LegacyProfile, LegacyRecord } from '../app/db/legacy.server';
import { asset, liability, official, position, saln } from '../app/db/schema';

type StoredProfile = Partial<Omit<LegacyProfile, 'saln_records'>> & { id: string; name: string; saln_records?: (Partial<LegacyRecord> & { year: number })[] };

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
