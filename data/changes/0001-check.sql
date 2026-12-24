-- Compares every value in the new tables with the newest saved JSON. "differences" must be 0.
WITH now AS (SELECT data_sha256, documents_json FROM legacy_firestore_captures ORDER BY captured_at DESC, data_sha256 DESC LIMIT 1),
d AS (SELECT d.value->>'$.id' AS id, d.value AS v FROM now, json_each(now.documents_json) d),
e AS (SELECT d.id AS id, x.key + 1 AS n, x.value AS v FROM d, json_each(d.v, '$.data.fields.saln_records.values') x),
old AS (
  SELECT 'official' AS t, id AS a, 0 AS b, 0 AS c, json_array(v->>'$.data.fields.slug.value', v->>'$.data.fields.name.value', v->>'$.data.fields.position.value', v->>'$.data.fields.agency.value', v->>'$.data.fields.status.value', v->>'$.data.fields.term_start.value', v->>'$.data.fields.term_end.value') AS vals FROM d
  UNION ALL SELECT 'entry', e.id, e.n, 0, json_array(v->>'$.fields.year.value', v->>'$.fields.total_assets.value' + 0.0, v->>'$.fields.total_liabilities.value' + 0.0, v->>'$.fields.net_worth.value' + 0.0, v->>'$.fields.date_filed.value', v->>'$.fields.status.value', v->>'$.fields.source_url.value', v->>'$.fields.source_description.value') FROM e
  UNION ALL SELECT 'asset', e.id, e.n, i.key + 1, json_array(i.value->>'$.fields.description.value', i.value->>'$.fields.value.value' + 0.0, i.value->>'$.fields.source.value') FROM e, json_each(e.v, '$.fields.assets.values') i
  UNION ALL SELECT 'liability', e.id, e.n, i.key + 1, json_array(i.value->>'$.fields.creditor.value', i.value->>'$.fields.nature.value', i.value->>'$.fields.balance.value' + 0.0) FROM e, json_each(e.v, '$.fields.liabilities.values') i),
new AS (
  SELECT 'official' AS t, o.id AS a, 0 AS b, 0 AS c, json_array(o.slug, o.name, CASE WHEN o.status = 'inactive' THEN 'Former ' ELSE '' END || p.title, p.agency, o.status, p.term_start, p.term_end) AS vals FROM official o LEFT JOIN position p ON p.official_id = o.id AND p.is_latest = 1
  UNION ALL SELECT 'entry', official_id, ordinal, 0, json_array(year, total_assets, total_liabilities, net_worth, date_filed, status, source_url, source_description) FROM saln
  UNION ALL SELECT 'asset', s.official_id, s.ordinal, i.ordinal, json_array(i.description, i.value, i.source) FROM asset i JOIN saln s ON s.id = i.saln_id
  UNION ALL SELECT 'liability', s.official_id, s.ordinal, i.ordinal, json_array(i.creditor, i.nature, i.balance) FROM liability i JOIN saln s ON s.id = i.saln_id)
SELECT (SELECT count(*) FROM official) AS official_rows, (SELECT count(*) FROM position) AS position_rows, (SELECT count(*) FROM saln) AS saln_rows,
  (SELECT count(*) FROM asset) AS asset_rows, (SELECT count(*) FROM liability) AS liability_rows, (SELECT count(*) FROM audit_log) AS audit_rows,
  (SELECT count(*) FROM (SELECT * FROM old EXCEPT SELECT * FROM new)) + (SELECT count(*) FROM (SELECT * FROM new EXCEPT SELECT * FROM old)) AS differences;
