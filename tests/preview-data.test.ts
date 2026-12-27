import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfigFromFile } from 'vite';
import saved from '../data/preview/officials.json';
import { listed } from './stored-officials';
import { loader as home } from '../app/routes/home';
import { loader as official } from '../app/routes/official.$slug';
import { readOfficials } from '../app/db/officials.server';
import { routeArgs } from './route-args';

test('the configured local preview shows all saved Home and profile records without a database', async () => {
  const settings = { ARCHIVE_ENVIRONMENT: 'preview', ARCHIVE_ADAPTER: 'local', TURSO_DATABASE_URL: undefined };
  const before = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  try {
    const listing = await (await home(routeArgs({ request: new Request('http://localhost/'), params: {}, context: {} }, '/'))).data.records;
    assert.ok(listing.officials, 'The configured preview must load the saved public records');
    assert.deepEqual(listing.officials.profiles, saved.profiles.map(listed));
    for (const profile of saved.profiles) {
      const { data: record } = await official(routeArgs({ request: new Request(`http://localhost/official/${profile.id}`), params: { slug: profile.id }, context: {} }, '/official/:slug'));
      assert.deepEqual(record.official, profile);
    }
    (await readOfficials())!.profiles[0].saln_records[0].net_worth = -123;
    assert.deepEqual((await readOfficials())!.profiles, saved.profiles, 'A caller cannot change the saved data');
    process.env.ARCHIVE_ENVIRONMENT = 'production';
    assert.equal(await readOfficials(), null, 'The local adapter outside preview does not serve the saved data');
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

async function definesFor(env: Record<string, string | undefined>) {
  const keys = ['WORKERS_CI_BRANCH', 'ARCHIVE_ENVIRONMENT', 'ARCHIVE_ADAPTER'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) { const value = env[key]; if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  try {
    const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, new URL('../vite.config.ts', import.meta.url).pathname);
    return (loaded?.config.define ?? {}) as Record<string, string>;
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
}

test('a Cloudflare preview build of a branch without Archive settings is built to use the saved public copy', async () => {
  const preview = await definesFor({ WORKERS_CI_BRANCH: 'feat/example' });
  assert.equal(preview['process.env.ARCHIVE_ENVIRONMENT'], '"preview"');
  assert.equal(preview['process.env.ARCHIVE_ADAPTER'], '"local"');
  for (const other of [{ WORKERS_CI_BRANCH: 'main' }, { WORKERS_CI_BRANCH: 'feat/example', ARCHIVE_ADAPTER: 'turso' }, {}]) {
    const defined = await definesFor(other);
    assert.ok(!('process.env.ARCHIVE_ENVIRONMENT' in defined) && !('process.env.ARCHIVE_ADAPTER' in defined), JSON.stringify(other));
  }
});

test('only the main build gets the default PostHog project, and a set value wins', async () => {
  const keys = ['WORKERS_CI_BRANCH', 'VITE_PUBLIC_POSTHOG_KEY', 'VITE_PUBLIC_POSTHOG_HOST'];
  const saved = keys.map(key => [key, process.env[key]] as const);
  const keyFor = async (env: Record<string, string>) => {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, env);
    await loadConfigFromFile({ command: 'build', mode: 'production' }, new URL('../vite.config.ts', import.meta.url).pathname);
    return process.env.VITE_PUBLIC_POSTHOG_KEY;
  };
  try {
    assert.match(await keyFor({ WORKERS_CI_BRANCH: 'main' }) ?? '', /^phc_/);
    assert.equal(await keyFor({ WORKERS_CI_BRANCH: 'main', VITE_PUBLIC_POSTHOG_KEY: 'from-dashboard' }), 'from-dashboard');
    assert.equal(await keyFor({ WORKERS_CI_BRANCH: 'feat/example' }), undefined);
    assert.equal(await keyFor({}), undefined);
  } finally {
    for (const [key, value] of saved) value === undefined ? delete process.env[key] : (process.env[key] = value);
  }
});
