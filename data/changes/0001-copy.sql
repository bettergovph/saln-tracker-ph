-- Change 0001: copy the newest saved JSON into the official, position, saln, asset and liability tables (#118).
-- Needs migration 0008. Run it once, then run 0001-check.sql.
-- A second run stops at the first official, because it already exists.
-- Undo before the site reads these tables: run drizzle/0008_down.sql and remove its row from __drizzle_migrations.

-- Earlier changes, from the full copy that each one saved. Old and new values use the previous JSON format.
INSERT INTO audit_log (changed_at, table_name, row_id, action, old_values, new_values, note)
WITH copies AS (SELECT captured_at, documents_json, row_number() OVER (ORDER BY captured_at, data_sha256) AS n FROM legacy_firestore_captures),
docs AS (SELECT c.n, c.captured_at, d.value->>'$.id' AS id, d.value AS doc FROM copies c, json_each(c.documents_json) d)
SELECT b.captured_at, 'official', b.id, CASE WHEN a.id IS NULL THEN 'insert' ELSE 'update' END, a.doc, b.doc, 'From the copies kept before the audit log'
FROM docs b LEFT JOIN docs a ON a.n = b.n - 1 AND a.id = b.id WHERE b.n > 1 AND a.doc IS NOT b.doc AND NOT EXISTS (SELECT 1 FROM audit_log) ORDER BY b.n, b.id;

-- The current data. The triggers log every row.
INSERT INTO official (id, slug, name, status)
SELECT d.value->>'$.id', d.value->>'$.data.fields.slug.value', d.value->>'$.data.fields.name.value', d.value->>'$.data.fields.status.value' FROM (SELECT documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1) c, json_each(c.documents_json) d;

INSERT INTO position (official_id, title, agency, term_start, term_end, is_latest)
SELECT d.value->>'$.id', CASE WHEN d.value->>'$.data.fields.status.value' = 'inactive' AND d.value->>'$.data.fields.position.value' LIKE 'Former %' THEN substr(d.value->>'$.data.fields.position.value', 8) ELSE d.value->>'$.data.fields.position.value' END,
  d.value->>'$.data.fields.agency.value', d.value->>'$.data.fields.term_start.value', d.value->>'$.data.fields.term_end.value', 1 FROM (SELECT documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1) c, json_each(c.documents_json) d
WHERE d.value->>'$.data.fields.position.value' IS NOT NULL;

INSERT INTO saln (official_id, ordinal, year, total_assets, total_liabilities, net_worth, date_filed, status, source_url, source_description)
SELECT d.value->>'$.id', e.key + 1, e.value->>'$.fields.year.value', e.value->>'$.fields.total_assets.value', e.value->>'$.fields.total_liabilities.value', e.value->>'$.fields.net_worth.value', e.value->>'$.fields.date_filed.value', e.value->>'$.fields.status.value', e.value->>'$.fields.source_url.value', e.value->>'$.fields.source_description.value'
FROM (SELECT documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1) c, json_each(c.documents_json) d, json_each(d.value, '$.data.fields.saln_records.values') e ORDER BY d.key, e.key;

INSERT INTO asset (saln_id, ordinal, description, value, source)
SELECT s.id, i.key + 1, i.value->>'$.fields.description.value', i.value->>'$.fields.value.value', i.value->>'$.fields.source.value'
FROM (SELECT documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1) c, json_each(c.documents_json) d, json_each(d.value, '$.data.fields.saln_records.values') e, json_each(e.value, '$.fields.assets.values') i JOIN saln s ON s.official_id = d.value->>'$.id' AND s.ordinal = e.key + 1;

INSERT INTO liability (saln_id, ordinal, creditor, nature, balance)
SELECT s.id, i.key + 1, i.value->>'$.fields.creditor.value', i.value->>'$.fields.nature.value', i.value->>'$.fields.balance.value'
FROM (SELECT documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1) c, json_each(c.documents_json) d, json_each(d.value, '$.data.fields.saln_records.values') e, json_each(e.value, '$.fields.liabilities.values') i JOIN saln s ON s.official_id = d.value->>'$.id' AND s.ordinal = e.key + 1;

UPDATE audit_log SET note = 'Change 0001: copied from the saved JSON' WHERE note IS NULL;
