import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { connectArchive } from '../app/db/client.server';
import { readOfficials } from '../app/db/officials.server';
import { migrateArchive, rollbackArchive } from '../scripts/migrate';
import { savedProfile, storeCapture, storeOfficials } from './stored-officials';

const change = (name: string) => readFile(new URL(`../data/changes/${name}`, import.meta.url), 'utf8');

async function withDatabase(check: (state: ReturnType<typeof connectArchive> & { url: string }) => Promise<void>, migrated = true) {
  const directory = await mkdtemp(join(tmpdir(), 'saln-tables-'));
  const url = `file:${join(directory, 'archive.db')}`, state = connectArchive({ url });
  try { if (migrated) await migrateArchive(state.db); await check({ ...state, url }); }
  finally { state.client.close(); await rm(directory, { recursive: true, force: true }); }
}

/** Point the site's reader at a local database, as it points at the hosted one. */
async function readingFrom(url: string, check: () => Promise<void>) {
  const previous = process.env;
  process.env = { ...previous, ARCHIVE_ENVIRONMENT: undefined, ARCHIVE_ADAPTER: 'turso', TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: undefined };
  try { await check(); }
  finally { process.env = previous; }
}

test('the copy keeps earlier changes in the audit log and its check finds any difference', () => withDatabase(async ({ client }) => {
  const senator = { name: 'Sample Person', slug: 'sample', position: 'Senator', agency: 'LEGISLATIVE', status: 'active', term_start: null, term_end: null, saln_records: [
    { year: 2023, total_assets: 100.25, total_liabilities: null, net_worth: 90, date_filed: null, status: 'submitted', source_url: 'https://example.org/a', source_description: 'A', assets: [{ description: 'Land', value: 100.25 }], liabilities: [{ creditor: 'Bank', nature: 'Loan', balance: 10.5 }] },
  ] };
  const copies = [
    [savedProfile('sample', senator)],
    [savedProfile('sample', { ...senator, position: 'Former Senator', status: 'inactive', term_end: '2025-06-30' }), savedProfile('added', { ...senator, slug: 'added', saln_records: [] })],
  ];
  for (const [index, documents] of copies.entries()) await storeCapture(client, documents, `2026-12-0${index + 1}T00:00:00.000Z`);
  await client.executeMultiple(await change('0001-copy.sql'));

  const history = (await client.execute("SELECT changed_at, row_id, action, old_values, new_values FROM audit_log WHERE note LIKE 'From the copies%' ORDER BY id")).rows;
  assert.deepEqual(history.map(row => [row.changed_at, row.row_id, row.action]), [['2026-12-02T00:00:00.000Z', 'added', 'insert'], ['2026-12-02T00:00:00.000Z', 'sample', 'update']]);
  assert.deepEqual(JSON.parse(String(history[1].old_values)), copies[0][0], 'The previous version can be restored from the log');
  assert.deepEqual({ ...(await client.execute("SELECT title, is_latest FROM position WHERE official_id = 'sample'")).rows[0] }, { title: 'Senator', is_latest: 1 });
  assert.equal((await client.execute('SELECT count(*) AS n FROM audit_log WHERE note IS NULL')).rows[0].n, 0);

  const check = await change('0001-check.sql');
  const compare = async () => { const { audit_rows, ...row } = (await client.execute(check)).rows[0]; assert.ok(audit_rows); return row; };
  const counts = { official_rows: 2, position_rows: 2, saln_rows: 1, asset_rows: 1, liability_rows: 1 };
  assert.deepEqual(await compare(), { ...counts, differences: 0 });
  const logged = async () => (await client.execute('SELECT count(*) AS n FROM audit_log')).rows[0].n;
  const before = await logged();
  await assert.rejects(client.executeMultiple(await change('0001-copy.sql')), /This official row already exists/, 'A second run changes nothing');
  assert.equal(await logged(), before, 'A second run adds no history');
  assert.deepEqual(await compare(), { ...counts, differences: 0 });
  for (const [edit, undo] of [
    ['UPDATE saln SET net_worth = net_worth + 0.01', 'UPDATE saln SET net_worth = 90'],
    ['UPDATE saln SET total_liabilities = 0', 'UPDATE saln SET total_liabilities = NULL'],
    ["UPDATE position SET title = 'Governor' WHERE official_id = 'sample'", "UPDATE position SET title = 'Senator' WHERE official_id = 'sample'"],
  ]) {
    await client.execute(edit); assert.equal((await compare()).differences, 2, edit);
    await client.execute(undo); assert.equal((await compare()).differences, 0, undo);
  }
}));

test('the audit log records every change by itself and cannot be rewritten', () => withDatabase(async ({ client, db }) => {
  await storeOfficials(db, [{ id: 'sample', name: 'Sample', position: 'Senator', saln_records: [{ year: 2023, net_worth: 90, assets: [{ description: 'Land', value: 1, source: null }], liabilities: [{ creditor: 'Bank', nature: 'Loan', balance: 2 }] }] }]);
  const latest = async () => (await client.execute('SELECT table_name, action, old_values, new_values FROM audit_log ORDER BY id DESC LIMIT 1')).rows[0];
  for (const [table, key, column, value] of [['liability', 'saln_id', 'balance', 3], ['asset', 'saln_id', 'value', 4], ['saln', 'id', 'net_worth', 5], ['position', 'id', 'agency', 'EXECUTIVE'], ['official', 'id', 'name', 'Renamed']] as const) {
    const columns = (await client.execute(`SELECT name FROM pragma_table_info('${table}')`)).rows.map(row => row.name);
    const before = { ...(await client.execute(`SELECT * FROM ${table}`)).rows[0] };
    const inserted = (await client.execute({ sql: "SELECT new_values FROM audit_log WHERE table_name = ? AND action = 'insert'", args: [table] })).rows;
    assert.deepEqual(inserted.map(row => JSON.parse(String(row.new_values))), [before], `${table}: insert`);
    assert.deepEqual(Object.keys(JSON.parse(String(inserted[0].new_values))), columns, `${table}: the log covers every column`);
    await client.execute({ sql: `UPDATE ${table} SET ${column} = ?`, args: [value] });
    const update = await latest(), after = { ...before, [column]: value };
    assert.deepEqual([update.table_name, update.action, JSON.parse(String(update.old_values)), JSON.parse(String(update.new_values))], [table, 'update', before, after]);
    await client.execute(`DELETE FROM ${table} WHERE ${key} IS NOT NULL`);
    const removed = await latest();
    assert.deepEqual([removed.table_name, removed.action, JSON.parse(String(removed.old_values)), removed.new_values], [table, 'delete', after, null]);
  }
  await assert.rejects(client.execute('DELETE FROM audit_log'), /cannot be deleted/);
  await assert.rejects(client.execute("UPDATE audit_log SET new_values = '{}'"), /Only an empty note/);
  await client.execute("UPDATE audit_log SET note = 'Reason' WHERE note IS NULL");
  await assert.rejects(client.execute("UPDATE audit_log SET note = 'Another reason'"), /Only an empty note/);
}));

test('an official can hold several positions, and the database refuses unusable data', () => withDatabase(async ({ client, db }) => {
  await storeOfficials(db, [{ id: 'sample', name: 'Sample', position: 'Vice President', saln_records: [{ year: 2023 }] }]);
  await client.execute("INSERT INTO position (official_id, title, is_latest) VALUES ('sample', 'Senator', 0)");
  for (const [sql, reason] of [
    ["INSERT INTO position (official_id, title, is_latest) VALUES ('sample', 'President', 1)", /This position row already exists/],
    ["INSERT INTO position (official_id, title, is_latest) VALUES ('sample', 'Former Senator', 0)", /position_title/],
    ["INSERT INTO official (id, slug, name) VALUES ('other', 'sample', 'Shared web address')", /This official row already exists/],
    ["INSERT INTO official (id, slug, name) VALUES ('other', 'other', ' ')", /official_name_present/],
    ["INSERT INTO official (id, slug, name, status) VALUES ('other', 'other', 'Other', 'retired')", /official_status/],
    ["INSERT INTO saln (official_id, ordinal, year) VALUES ('sample', 1, 2024)", /This saln row already exists/],
    ["INSERT INTO saln (official_id, ordinal, year) VALUES ('sample', 0, 2024)", /saln_ordinal_positive/],
    ["INSERT INTO saln (official_id, ordinal, year) VALUES ('sample', 'two', 2024)", /saln_ordinal_positive/],
    ["INSERT INTO asset (saln_id, ordinal) SELECT id, 0 FROM saln", /asset_ordinal/],
    ["INSERT INTO asset (saln_id, ordinal) SELECT id, 'two' FROM saln", /asset_ordinal/],
    ["INSERT INTO liability (saln_id, ordinal) SELECT id, 0 FROM saln", /liability_ordinal/],
    ["INSERT INTO liability (saln_id, ordinal) SELECT id, 'two' FROM saln", /liability_ordinal/],
    ["INSERT INTO saln (official_id, ordinal, year) VALUES ('sample', 2, 'not-a-year')", /saln_year/],
    ["INSERT INTO saln (official_id, ordinal, year) VALUES ('nobody', 1, 2024)", /FOREIGN KEY/],
    ["UPDATE saln SET net_worth = '12M'", /saln_amounts/],
    ["INSERT INTO asset (saln_id, ordinal, value) SELECT id, 1, 'unknown' FROM saln", /asset_value/],
    ["INSERT INTO liability (saln_id, ordinal, balance) SELECT id, 1, 'unknown' FROM saln", /liability_balance/],
  ] as const) await assert.rejects(client.execute(sql), reason, sql);
}));

test('OR REPLACE is refused, because it would delete or rewrite a row without logging it', () => withDatabase(async ({ client, db }) => {
  const record = { year: 2023, assets: [{ description: 'Land', value: 1, source: null }, { description: 'Car', value: 2, source: null }], liabilities: [{ creditor: 'Bank', nature: 'Loan', balance: 3 }, { creditor: 'Fund', nature: 'Loan', balance: 4 }] };
  await storeOfficials(db, [{ id: 'sample', name: 'Sample', position: 'Senator', saln_records: [record, { year: 2024 }] }, { id: 'other', name: 'Other', position: 'Mayor' }]);
  const everything = async () => Promise.all(['official', 'position', 'saln', 'asset', 'liability', 'audit_log'].map(async table => (await client.execute(`SELECT * FROM ${table} ORDER BY rowid`)).rows.map(row => ({ ...row }))));
  const before = await everything();
  for (const sql of [
    "INSERT OR REPLACE INTO official (id, slug, name) VALUES ('sample', 'new', 'Same id')",
    "INSERT OR REPLACE INTO official (id, slug, name) VALUES ('new', 'sample', 'Same slug')",
    "UPDATE OR REPLACE official SET id = 'other' WHERE id = 'sample'",
    "UPDATE OR REPLACE official SET slug = 'other' WHERE id = 'sample'",
    "INSERT OR REPLACE INTO position (id, official_id, title, is_latest) VALUES (1, 'other', 'Governor', 0)",
    "INSERT OR REPLACE INTO position (official_id, title, is_latest) VALUES ('sample', 'President', 1)",
    "UPDATE OR REPLACE position SET id = 2 WHERE id = 1",
    "UPDATE OR REPLACE position SET official_id = 'sample' WHERE official_id = 'other'",
    "INSERT OR REPLACE INTO saln (id, official_id, ordinal, year) VALUES (1, 'other', 1, 2025)",
    "INSERT OR REPLACE INTO saln (official_id, ordinal, year) VALUES ('sample', 2, 2025)",
    "UPDATE OR REPLACE saln SET id = 2 WHERE id = 1",
    "UPDATE OR REPLACE saln SET ordinal = 1 WHERE ordinal = 2",
    "INSERT OR REPLACE INTO asset (saln_id, ordinal, value) VALUES (1, 2, 9)",
    "UPDATE OR REPLACE asset SET ordinal = 1 WHERE ordinal = 2",
    "INSERT OR REPLACE INTO liability (saln_id, ordinal, balance) VALUES (1, 2, 9)",
    "UPDATE OR REPLACE liability SET ordinal = 1 WHERE ordinal = 2",
  ]) {
    await assert.rejects(client.execute(sql), /This \w+ row already exists and cannot be replaced/, sql);
    assert.deepEqual(await everything(), before, sql);
  }
  await assert.rejects(client.execute("INSERT OR REPLACE INTO audit_log (id, table_name, row_id, action) VALUES (1, 'saln', '1', 'delete')"), /audit log row cannot be replaced/);
  assert.deepEqual(await everything(), before);
  // An update may repeat its own key or move to a free one.
  await client.execute("UPDATE official SET id = id, slug = slug");
  await client.execute('UPDATE position SET id = id, is_latest = is_latest');
  await client.execute("UPDATE saln SET ordinal = 3 WHERE ordinal = 2");
  await client.execute('UPDATE asset SET ordinal = 3 WHERE ordinal = 2');
  await client.execute('UPDATE liability SET ordinal = ordinal');
}));

test('the site reads only the latest position of each official', () => withDatabase(async ({ client, db, url }) => {
  await storeOfficials(db, [{ id: 'sample', name: 'Sample', position: 'Vice President', saln_records: [{ year: 2023 }] }]);
  await client.execute("INSERT INTO position (official_id, title, is_latest) VALUES ('sample', 'Senator', 0)");
  await readingFrom(url, async () => {
    assert.deepEqual((await readOfficials())!.profiles.map(profile => [profile.id, profile.position]), [['sample', 'Vice President']]);
  });
}));

test('a profile read returns only the officials whose ID or slug matches, exactly as the full read does', () => withDatabase(async ({ db, url }) => {
  const entry = (year: number) => ({ year, net_worth: year, assets: [{ description: `Land ${year}`, value: 1, source: null }], liabilities: [{ creditor: `Bank ${year}`, nature: null, balance: 2 }] });
  await storeOfficials(db, [
    { id: 'first', slug: 'old-first', name: 'First', position: 'Senator', saln_records: [entry(2023), entry(2024)] },
    { id: 'second', name: 'Second', saln_records: [entry(2022)] },
    { id: 'third', slug: 'first', name: 'Third', position: 'Mayor' },
  ]);
  await readingFrom(url, async () => {
    const { profiles } = (await readOfficials())!;
    assert.equal(profiles.length, 3);
    for (const keys of [['first'], ['old-first'], ['second'], ['third', 'second']]) {
      assert.deepEqual((await readOfficials(keys))!.profiles, profiles.filter(({ id, slug }) => keys.includes(id) || keys.includes(slug)), keys.join());
    }
    assert.equal(await readOfficials(['nobody']), null);
  });
}));

test('the site reads in one read-only batch, returns nothing for empty tables and fails without them', async t => {
  await withDatabase(({ client, url }) => readingFrom(url, async () => {
    const calls = (['batch', 'execute', 'executeMultiple', 'migrate', 'transaction'] as const).map(name => t.mock.method(Object.getPrototypeOf(client) as typeof client, name));
    assert.equal(await readOfficials(), null);
    assert.deepEqual(calls.map(call => call.mock.callCount()), [1, 0, 0, 0, 0]);
    assert.equal(calls[0].mock.calls[0].arguments[1], 'read');
    t.mock.restoreAll();
  }));
  await withDatabase(({ url }) => readingFrom(url, async () => {
    await assert.rejects(readOfficials(), /no such table/);
  }), false);
});

test('migration 0008 copies the document paths of an existing database, and it can be rolled back with data', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'saln-upgrade-'));
  const { client, db } = connectArchive({ url: `file:${join(directory, 'archive.db')}` });
  try {
    const before = join(directory, 'drizzle');
    await cp(new URL('../drizzle', import.meta.url), before, { recursive: true });
    const journal = JSON.parse(await readFile(join(before, 'meta/_journal.json'), 'utf8'));
    await writeFile(join(before, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.filter((entry: { idx: number }) => entry.idx < 8) }));
    await migrate(db, { migrationsFolder: before });
    // Only the copy is under test, so the row's parents are left out.
    const row = { path: '/saln/sample.pdf', source_document_id: 'document', sha256: 'a'.repeat(64), manifest_id: 'manifest' };
    await client.executeMultiple(`PRAGMA foreign_keys = OFF; INSERT INTO legacy_documents VALUES ('${Object.values(row).join("', '")}'); PRAGMA foreign_keys = ON;`);

    await migrateArchive(db);
    assert.deepEqual((await client.execute('SELECT * FROM document_path')).rows.map(stored => ({ ...stored })), [row]);

    await storeOfficials(db, [{ id: 'sample', name: 'Sample', position: 'Senator', saln_records: [{ year: 2023, assets: [{ description: 'Land', value: 1, source: null }], liabilities: [{ creditor: 'Bank', nature: 'Loan', balance: 2 }] }] }]);
    await rollbackArchive(client);
    await migrateArchive(db);
    assert.equal((await client.execute('SELECT count(*) AS n FROM audit_log')).rows[0].n, 0);
  } finally { client.close(); await rm(directory, { recursive: true, force: true }); }
});
