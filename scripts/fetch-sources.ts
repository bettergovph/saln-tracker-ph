import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export type Fetched = { url: string; status: number | 'cached' | 'failed' | 'skipped'; path: string | null; note?: string };

/**
 * Fetch many public pages for source research: hosts run side by side, each host gets at most two requests at a time,
 * and a page saved by an earlier run is read from disk. Only complete, successful responses are saved.
 */
export async function fetchSources(urls: string[], directory = '.data/fetch', { perHost = 2, timeoutMs = 60_000, log = (_: Fetched) => {} } = {}) {
  await mkdir(directory, { recursive: true });
  const hosts = new Map<string, string[]>();
  for (const url of new Set(urls)) {
    const { host } = new URL(url);
    hosts.set(host, [...hosts.get(host) ?? [], url]);
  }
  const results: Fetched[] = [];
  const add = (result: Fetched) => { results.push(result); log(result); };
  await Promise.all([...hosts.values()].map(async queue => {
    let refused = false;
    const lane = async () => {
      for (let url = queue.shift(); url; url = queue.shift()) {
        const path = join(directory, createHash('sha256').update(url).digest('hex'));
        if (await stat(path).then(() => true, () => false)) { add({ url, status: 'cached', path }); continue; }
        if (refused) { add({ url, status: 'skipped', path: null, note: 'host returned 429; retry later' }); continue; }
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
          const body = Buffer.from(await response.arrayBuffer());
          if (response.status === 429) refused = true;
          if (!response.ok) { add({ url, status: response.status, path: null }); continue; }
          // Rename last, so an interrupted run never leaves a partial page that looks saved.
          const partial = `${path}.${randomUUID()}.partial`;
          await writeFile(partial, body);
          await rename(partial, path);
          add({ url, status: response.status, path });
        } catch (error) {
          add({ url, status: 'failed', path: null, note: error instanceof Error ? error.message : String(error) });
        }
      }
    };
    await Promise.all(Array.from({ length: perHost }, lane));
  }));
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = await readFile(process.argv[2] ?? '/dev/stdin', 'utf8');
  const urls = list.split('\n').map(line => line.trim()).filter(Boolean);
  await fetchSources(urls, undefined, { log: ({ status, path, url, note }) => console.log([status, path ?? '-', url, note].filter(Boolean).join('\t')) });
}
