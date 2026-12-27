import { readFile } from 'node:fs/promises';
import { get } from 'node:https';
import { setDefaultAutoSelectFamily } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import type { Official, SalnEntry } from '../app/db/officials.server';

// Not news pages: files we host, copies that are already archived, scans, social posts, and pages that load their figures separately.
const skipped = /^https?:\/\/(?:saln\.bettergov\.ph|web\.archive\.org|docs\.congress\.hrep\.online|images\.gmanews\.tv|moneypolitics\.pcij\.org|drive\.google\.com|(?:www\.)?(?:slideshare\.net|facebook\.com))\/|^https?:\/\/[^/]+\/?$|\.pdf(?:[?#]|$)/i;

type Entry = Pick<SalnEntry, 'year' | 'net_worth' | 'total_assets' | 'total_liabilities' | 'source_url'>;
type Profile = Pick<Official, 'id'> & { saln_records: Entry[] };
export type Finding = { url: string; copy?: string; error?: string; figures: string[] };

/** The Internet Archive can take 20 seconds to connect, and fetch gives up after 10. */
const request = (url: string) => new Promise<string>((resolve, reject) => {
  const call = get(url, { headers: { 'User-Agent': 'archive-sources/1.0 (one request at a time)' }, timeout: 60_000 }, response => {
    let body = '';
    response.setEncoding('utf8').on('data', chunk => { body += chunk; }).on('error', reject)
      .on('end', () => response.statusCode === 200 ? resolve(body) : reject(new Error(`the Internet Archive answered ${response.statusCode}`)));
  }).on('timeout', () => call.destroy(new Error('the Internet Archive did not answer'))).on('error', reject);
});

/** Look up, one at a time, the newest Internet Archive copy of each cited news page that has none listed. */
export async function findCopies(profiles: Profile[], known: Record<string, string>, { ask = request, pauseMs = 5_000, report = (_: Finding) => {} } = {}) {
  const cited = new Map<string, Finding>();
  for (const { id, saln_records } of profiles) for (const entry of saln_records) {
    for (const url of entry.source_url?.match(/https?:\/\/\S+/g) ?? []) {
      if (known[url] || skipped.test(url)) continue;
      const finding = cited.get(url) ?? { url, figures: [] };
      const amounts = [entry.net_worth, entry.total_assets, entry.total_liabilities].map(value => value?.toLocaleString('en-US', { minimumFractionDigits: 2 }) ?? 'unknown');
      finding.figures.push(`${id} ${entry.year}: net worth ${amounts[0]}, assets ${amounts[1]}, liabilities ${amounts[2]}`);
      cited.set(url, finding);
    }
  }
  for (const finding of cited.values()) {
    try {
      // In trials a plain address was found more often than an encoded one, so escape only what would end it early.
      const lookup = `https://archive.org/wayback/available?timestamp=${new Date().getFullYear() + 1}&url=${finding.url.replaceAll('&', '%26').replaceAll('#', '%23')}`;
      // A busy Archive sometimes answers "no copy" for a page it has. Asking twice helps but does not rule it out.
      for (let tries = 0; tries < 2 && !finding.copy; tries++) {
        if (tries) await delay(pauseMs);
        const { closest } = JSON.parse(await ask(lookup)).archived_snapshots;
        // Captures of error pages are listed too.
        if (closest?.status === '200') finding.copy = closest.url.replace(/^http:/, 'https:');
      }
    } catch (error) {
      finding.error = error instanceof Error ? error.message : String(error);
    }
    report(finding);
    await delay(pauseMs);
  }
  return [...cited.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Node otherwise allows each address a quarter of a second to connect.
  setDefaultAutoSelectFamily(false);
  const read = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
  const findings = await findCopies((await read('data/preview/officials.json')).profiles, await read('app/archive/source-archives.json'), {
    report: ({ url, copy, error, figures }) => console.log(
      copy ? `FOUND   Open the copy, check these figures, then add this line to app/archive/source-archives.json:\n  ${JSON.stringify(url)}: ${JSON.stringify(copy)},`
        : error ? `FAILED  ${error}. Try again later:\n  ${url}`
          : `NO COPY Confirm in a browser, where the Internet Archive offers to save a page it does not have:\n  https://web.archive.org/web/*/${url}`,
      ...figures.map(figure => `\n    ${figure}`)),
  });
  console.log(findings.length ? `${findings.length} cited news pages have no archived copy listed` : 'Every cited news page has an archived copy listed');
}
