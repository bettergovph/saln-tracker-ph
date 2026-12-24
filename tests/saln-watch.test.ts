import assert from 'node:assert/strict';
import test from 'node:test';
import { newsLeads } from '../scripts/saln-watch';

test('news leads need SALN and a release word in the title, and a recent date', () => {
  const item = (title: string, date: string, link = 'https://example.test/a?x=1&amp;y=2') => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;
  const rss = `<rss><channel>${[
    item('Senators release 2026 SALNs - Inquirer', 'Mon, 21 Dec 2026 01:00:00 GMT'),
    item('SALN SINKS SARA: Senate ousts VP', 'Mon, 21 Dec 2026 01:00:00 GMT', 'https://example.test/b'),
    item('Senators release their net worth', 'Mon, 21 Dec 2026 01:00:00 GMT', 'https://example.test/c'),
    item('Senators release 2025 SALNs', 'Mon, 01 Jun 2026 01:00:00 GMT', 'https://example.test/d'),
    item('Senators release SALNs', 'not a date', 'https://example.test/e'),
  ].join('')}</channel></rss>`;
  const leads = newsLeads(rss, new Date('2026-12-24T00:00:00Z'));
  assert.deepEqual(leads.map(lead => lead.title), ['SALN news: Senators release 2026 SALNs - Inquirer']);
  assert.equal(leads[0].url, 'https://example.test/a?x=1&y=2');
  assert.equal(leads[0].note, 'Published 2026-12-21');
});
