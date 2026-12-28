import assert from 'node:assert/strict';
import test from 'node:test';
import saved from '../data/preview/officials.json';
import { loader as official } from '../app/routes/official.$slug';
import { loader as sitemap } from '../app/routes/sitemap';
import { routeArgs } from './route-args';

test('the sitemap lists the public pages and the address each profile loads at', async () => {
  Object.assign(process.env, { ARCHIVE_ENVIRONMENT: 'preview', ARCHIVE_ADAPTER: 'local' });
  const xml = await (await sitemap()).text();
  const paths = [...xml.matchAll(/<loc>https:\/\/saln\.bettergov\.ph(.*?)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(paths.slice(0, 3), ['/', '/about', '/resources']);
  assert.equal(paths.length, saved.profiles.length + 3);
  for (const path of paths.slice(3)) {
    const slug = path.replace('/official/', '');
    const { data } = await official(routeArgs({ request: new Request(`http://localhost${path}`), params: { slug }, context: {} }, '/official/:slug'));
    assert.equal(data.official?.id, slug);
  }
});
