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
- Links such as `#legacy-entry-2` follow an entry's place in the profile, which `saln.ordinal` sets. Never renumber. A new entry takes the official's highest ordinal plus 1. Remove only an official's last entry: removing an earlier one moves the links after it.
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

Migration `0008` creates the tables. [0001-copy.sql](../data/changes/0001-copy.sql) fills them from the newest saved Firebase copy, and [0001-check.sql](../data/changes/0001-check.sql) compares the two. Run these in order, **before** merging the code that reads the tables:

1. Back up the database.
2. Check that the last row of `SELECT * FROM __drizzle_migrations ORDER BY created_at` has `created_at` 1790885146230 (migration `0007`).
3. Check that the console accepts a trigger. This must return `ok`:

   ```sql
   CREATE TABLE console_test (v TEXT);
   CREATE TABLE console_test_log (v TEXT);
   CREATE TRIGGER console_test_copy AFTER INSERT ON console_test BEGIN INSERT INTO console_test_log VALUES (new.v); END;
   INSERT INTO console_test VALUES ('ok');
   SELECT v FROM console_test_log;
   DROP TABLE console_test;
   DROP TABLE console_test_log;
   ```

4. Run `drizzle/0008_officials.sql`, then `data/changes/0001-copy.sql`.
5. Record the migration, so that `archive:migrate` does not run it again:

   ```sql
   INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('30bb6683189766933a085d5607884f1991d234c46ec06d55b3a0ab6bd45d88c1', 1798131663439);
   ```

   The hash is the SHA-256 of `drizzle/0008_officials.sql`. `created_at` is its `when` value in `drizzle/meta/_journal.json`.
6. Run `data/changes/0001-check.sql`. `differences` must be 0.
7. Merge, then compare every live profile page with its earlier version.

If step 2 or 3 fails, stop: do not run step 4. Drop any `console_test` tables left behind.

If step 4, 5 or 6 fails, or `differences` is not 0, do not merge. Run `drizzle/0008_down.sql`, delete the `__drizzle_migrations` row if it was added, and start again from step 4.

If step 7 finds a problem, revert the pull request. Never run `drizzle/0008_down.sql` while the merged code is live, because the default pages would fail.

Make no data change and import no manifest between the copy and the merge. To undo, revert the pull request; the saved copy and `legacy_documents` are untouched. After later data changes, reverting shows the old data again, without those changes. To remove the tables before the merge, run `drizzle/0008_down.sql` and delete the `__drizzle_migrations` row.

Any other hosted database used for development or staging needs the same migration and copy. If `archive:migrate` already applied `0008` there, skip steps 2 to 5: run only `data/changes/0001-copy.sql`, then `data/changes/0001-check.sql`. Without the migration, its default pages fail with "no such table: official". With the migration but no copy, they show the Reviewed Archive. A local database that holds a saved copy is filled the same way: `npm run archive:migrate`, then `sqlite3 .data/archive.db < data/changes/0001-copy.sql`.
