# Changing the default pages' data

`/` and `/official/:slug` read ordinary tables in the Turso database. They are separate from the Reviewed Archive, which changes only through manifests.

| Table | One row for |
| --- | --- |
| `official` | a person on the default pages: `id`, `slug`, `name`, `status` (`active`, `inactive` or NULL) |
| `position` | a position an official holds or held; the site shows the one with `is_latest = 1` |
| `saln` | a SALN entry: year, totals, dates, status and source |
| `asset` | a declared asset in an entry |
| `liability` | a declared liability in an entry |
| `audit_log` | every insert, update and delete in the tables above, written by triggers |
| `document_path` | an old `/saln/...` PDF path and the reviewed Source Document it matches (written by `identities` manifests) |

If `official` is empty, the site shows the Reviewed Archive instead. The local preview (`ARCHIVE_ADAPTER=local`) reads saved JSON, not these tables.

## Make a change

1. Write a numbered file, `data/changes/NNNN-name.sql`, with the source of the new values and the SQL that undoes it.
2. Rehearse it on a local database.
3. The project owner runs it in the Turso console.

Rules:

- Guard every column an `UPDATE` sets, so that a wrong assumption changes nothing, for example `AND total_assets IS NULL`. Then check the rows you expected did change.
- Before you start, `SELECT count(*) FROM audit_log WHERE note IS NULL` must be 0. If it is not, an earlier change has no note: find out which one and add its note first. A note cannot be changed later.
- Finish with `UPDATE audit_log SET note = '...' WHERE note IS NULL`, to record why.
- After the change, run the [check for stray rows](#check-for-stray-rows).
- A missing amount or date is NULL, never 0 or a guess. Keep partial dates (`2024`, `2024-05`) as they are.
- Store the position title, such as `Senator`, never `Former Senator`. The site adds "Former" when the official's `status` is `inactive`.
- Links such as `#entry-2` follow an entry's place in the profile, which `saln.ordinal` sets. Old `#legacy-entry-2` links still work. Never renumber. A new entry takes the official's highest ordinal plus 1. Remove only an official's last entry: removing an earlier one moves the links after it.
- Never use `OR REPLACE` or `ON CONFLICT`. `OR REPLACE` deletes rows without logging them, so the database refuses to replace a row. Use `UPDATE` or a plain `INSERT`.
- `official.id` is the profile's web address. Never change it.

### Example: add totals

The officials in these examples are made up.

```sql
-- Change NNNN: totals for Example Person's 2031 entry.
-- Source: https://example.org/example-person-2031.pdf
-- Undo: set the three totals back to NULL for the same entry.
UPDATE saln SET total_assets = 1500000.50, total_liabilities = 200000, net_worth = 1300000.50
WHERE official_id = 'example-person' AND ordinal = 1 AND year = 2031
  AND total_assets IS NULL AND total_liabilities IS NULL AND net_worth IS NULL;

UPDATE audit_log SET note = 'Change NNNN: totals from the 2031 SALN' WHERE note IS NULL;
```

### Example: add a new position

Set the old position to `is_latest = 0`, then insert the new one with `is_latest = 1`. The database allows only one latest position per official.

```sql
-- Change NNNN: Sample Person became Vice President.
-- Source: https://example.org/proclamation
-- Undo: delete the new row, then set the Senator row back to is_latest = 1.
UPDATE position SET is_latest = 0
WHERE official_id = 'sample-person' AND title = 'Senator' AND is_latest = 1;

INSERT INTO position (official_id, title, agency, term_start, is_latest, source_url, source_description)
SELECT 'sample-person', 'Vice President', 'EXECUTIVE', '2031-06-30', 1, 'https://example.org/proclamation', 'Proclamation'
WHERE NOT EXISTS (SELECT 1 FROM position WHERE official_id = 'sample-person' AND is_latest = 1);

UPDATE audit_log SET note = 'Change NNNN: new position' WHERE note IS NULL;
```

### Archived copies of news sources

News pages move and disappear, so the site shows an "Archived copy" link beside a source listed in [source-archives.json](../app/archive/source-archives.json), which maps the exact address in `source_url` to its Internet Archive copy.

After a data change that cites a new article is live:

1. Run `npm run archive:refresh-preview` to get the live entries, then `npm run archive:sources`. It looks up each cited article that is not listed yet, so it is safe to repeat.
2. For each `FOUND` article, open the copy and check that it shows the printed figures. Some captures are error pages, or were taken before the article was complete. If it is good, add the printed line to the list.
3. For each `NO COPY` article, open the printed link in a browser to confirm, because the lookup can miss a copy. If there is none, ask the project owner before saving one there: it creates a permanent public copy on another site. Then run the command again to get its address.
4. Commit the changed list.

The command only looks up copies. The Internet Archive refuses scripts that open or save pages, so do those steps in a browser.

Host only official documents on this site, such as Senate and House tables. Link to news articles and never copy them.

### Check for stray rows

SQLite refuses a row that points to a missing official or entry only when the connection has foreign keys turned on. This must return no rows:

```sql
SELECT 'position' AS table_name, official_id AS missing FROM position WHERE official_id NOT IN (SELECT id FROM official)
UNION ALL SELECT 'saln', official_id FROM saln WHERE official_id NOT IN (SELECT id FROM official)
UNION ALL SELECT 'asset', saln_id FROM asset WHERE saln_id NOT IN (SELECT id FROM saln)
UNION ALL SELECT 'liability', saln_id FROM liability WHERE saln_id NOT IN (SELECT id FROM saln);
```

## Read the log and reverse a change

```sql
SELECT id, changed_at, table_name, row_id, action, old_values, new_values, note FROM audit_log ORDER BY id DESC LIMIT 20;
```

`row_id` is the row's `id`, or `saln_id/ordinal` for an asset or liability. To reverse an `update`, write a new change that sets the columns back to `old_values`. Reverse a `delete` by inserting `old_values`, and an `insert` by deleting the row. Entries noted "From the copies kept before the audit log" hold the earlier JSON format, one whole official per row.

The log cannot be deleted or rewritten; only an empty note can be filled in. It cannot tell who made a change.

## First copy (change 0001)

This one-time step is finished. Production ran it on 25 December 2026, before [PR #125](https://github.com/bettergovph/saln-tracker-ph/pull/125) was merged. Migration `0008` created the tables, [0001-copy.sql](../data/changes/0001-copy.sql) filled them from the newest saved [Firebase copy](firebase-migration.md), and [0001-check.sql](../data/changes/0001-check.sql) compared the two, with 0 differences. The saved copy and `legacy_documents` were left untouched. Never run `drizzle/0008_down.sql` while the live code reads these tables, because the default pages would fail.

A new development or staging database gets these tables' data from a copy of the production tables, because the old Firebase collection is outdated (it has 49 profiles; the site has 61). The triggers log inserted rows with an empty note, so fill in the note afterwards.

A **local** database that still holds the old saved copy (`legacy_firestore_captures`) but has empty tables can fill them from it, with that older data. Run `npm run archive:migrate`, then `sqlite3 .data/archive.db < data/changes/0001-copy.sql`, then `sqlite3 .data/archive.db < data/changes/0001-check.sql`; `differences` must be 0. For a staging database, follow [develop.md](develop.md#deliberate-staging-preparation) instead.

Without migration `0008`, the default pages fail with "no such table: official". With the migration but empty tables, they show the Reviewed Archive.
