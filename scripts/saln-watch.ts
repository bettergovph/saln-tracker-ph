import { pathToFileURL } from 'node:url';

// Weekly look for news of new SALN releases by any public official. It only reads a public news feed and opens one GitHub issue per story; it never touches the site or its data.
export type Lead = { key: string; title: string; url: string; note: string };

const NEWS_FEED = 'https://news.google.com/rss/search?q=SALN+when:14d&hl=en-PH&gl=PH&ceid=PH:en';
const NEWS_WORDS = /releas|made public|make public|bare[sd]?\b|reveal|richest|net worth/i;
const MAX_ISSUES = 5;

const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

export function newsLeads(rss: string, now: Date, days = 10): Lead[] {
  const leads: Lead[] = [];
  for (const [, item] of rss.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = decode(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 150);
    const url = decode(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '').trim();
    const published = new Date(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
    if (!title || !url || !/saln/i.test(title) || !NEWS_WORDS.test(title)) continue;
    if (!(now.getTime() - published.getTime() <= days * 86_400_000)) continue; // also drops an unparseable date
    leads.push({ key: `news:${url}`, title: `SALN news: ${title}`, url, note: `Published ${published.toISOString().slice(0, 10)}` });
  }
  return leads;
}

async function github(path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, { ...init, headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', ...init.headers } });
  if (!response.ok && response.status !== 422) throw new Error(`GitHub ${path}: HTTP ${response.status}`);
  return response;
}

async function reportedKeys() {
  const keys = new Set<string>();
  for (let page = 1; page <= 10; page++) { // ponytail: 1000 issues; page further if the label ever grows past that
    const issues = await (await github(`/issues?labels=saln-watch&state=all&per_page=100&page=${page}`)).json() as { body?: string }[];
    for (const issue of issues) for (const [, key] of (issue.body ?? '').matchAll(/<!-- saln-watch:(.+?) -->/g)) keys.add(key);
    if (issues.length < 100) break;
  }
  return keys;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run') || !process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY;
  const response = await fetch(NEWS_FEED, { headers: { 'user-agent': 'saln-watch (+https://saln.bettergov.ph)' }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`News feed: HTTP ${response.status}`);
  const leads = newsLeads(await response.text(), new Date());
  const reported = dryRun ? new Set<string>() : await reportedKeys();
  const fresh = leads.filter(lead => !reported.has(lead.key));
  console.log(`${leads.length} lead(s), ${fresh.length} new${dryRun ? ' (dry run, nothing filed)' : ''}.`);
  if (!dryRun) await github('/labels', { method: 'POST', body: JSON.stringify({ name: 'saln-watch', color: '1d76db', description: 'Possible news of new SALN releases, found by the weekly search' }) });
  for (const lead of fresh.slice(0, MAX_ISSUES)) {
    console.log(`- ${lead.title}\n  ${lead.url}`);
    if (dryRun) continue;
    const body = `${lead.note}\n\nSource: ${lead.url}\n\nFound by the weekly SALN news search. Nothing on the site has changed. Read the source first: a headline is not a verified filing, and any change to the archive goes through the usual reviewed route.\n\n<!-- saln-watch:${lead.key} -->`;
    await github('/issues', { method: 'POST', body: JSON.stringify({ title: lead.title.slice(0, 200), body, labels: ['saln-watch'] }) });
  }
  if (fresh.length > MAX_ISSUES) console.log(`${fresh.length - MAX_ISSUES} more lead(s) held for the next run.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
