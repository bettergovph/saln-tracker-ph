import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fetchSources } from '../scripts/fetch-sources';

test('source fetches overlap across hosts, stay within two per host, and save only successful pages', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'saln-fetch-'));
  let total = 0, peakTotal = 0, peakHost = 0, requests = 0;
  const servers = await Promise.all([0, 1, 2].map(async () => {
    let active = 0;
    const server = createServer(async (request, response) => {
      requests++; peakHost = Math.max(peakHost, ++active); peakTotal = Math.max(peakTotal, ++total);
      await delay(50);
      active--; total--;
      response.statusCode = request.url === '/missing' ? 404 : request.url === '/busy' ? 429 : 200;
      response.end(`page ${request.url}`);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    return server;
  }));
  try {
    const hosts = servers.map(server => `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    const pages = hosts.flatMap(host => [1, 2, 3, 4].map(page => `${host}/${page}`));
    const first = await fetchSources([...pages, pages[0], `${hosts[0]}/missing`], directory);
    assert.equal(first.length, 13, 'A repeated URL is fetched once');
    assert.equal(peakHost, 2);
    assert.ok(peakTotal > 2, 'Hosts must not wait for each other');
    assert.equal(await readFile(first.find(row => row.url === pages[5])!.path!, 'utf8'), 'page /2');
    assert.equal(first.find(row => row.status === 404)?.path, null);
    assert.equal((await readdir(directory)).length, 12);

    requests = 0;
    const second = await fetchSources([...pages, `${hosts[0]}/missing`], directory);
    assert.equal(second.filter(row => row.status === 'cached').length, 12);
    assert.equal(requests, 1, 'Only the page that failed is requested again');

    const refused = await fetchSources([`${hosts[1]}/busy`, ...[5, 6, 7, 8].map(page => `${hosts[1]}/${page}`)], directory);
    assert.ok(refused.some(row => row.status === 'skipped'), 'A host that returns 429 gets no more requests in that run');
  } finally {
    for (const server of servers) server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
