import assert from 'node:assert/strict';
import test from 'node:test';
import { findCopies } from '../scripts/archive-sources';

test('only unlisted news pages are looked up, a "no copy" answer is checked twice, and captures of error pages are not offered', async () => {
  const news = 'https://news.example/', copy = `web.archive.org/web/20260102030405/${news}`;
  const entry = (source_url: string, net_worth: number | null = 53_290_120.5) => ({ year: 2016, net_worth, total_assets: null, total_liabilities: 0, source_url });
  const asked: string[] = [];
  const ask = async (url: string) => {
    const page = new URL(url).searchParams.get('url')!.slice(news.length);
    asked.push(page);
    if (page === 'busy') throw new Error('the Internet Archive answered 503');
    const status = page === 'slow' && asked.filter(name => name === page).length === 1 ? undefined : { good: '200', slow: '200', blocked: '204' }[page];
    return JSON.stringify({ archived_snapshots: status ? { closest: { status, url: `http://${copy}${page}` } } : {} });
  };
  const findings = await findCopies([
    { id: 'one', saln_records: [entry(`${news}good https://saln.bettergov.ph/saln/a.pdf https://pcij.org/ ${news}known`), entry(`${news}blocked ${news}busy`)] },
    { id: 'two', saln_records: [entry(`${news}good ${news}new ${news}slow`, null)] },
  ], { [`${news}known`]: `https://${copy}known` }, { ask, pauseMs: 0 });
  assert.deepEqual(asked, ['good', 'blocked', 'blocked', 'busy', 'new', 'new', 'slow', 'slow']);
  assert.deepEqual(findings.map(({ url, copy, error }) => [url.slice(news.length), copy, error]), [
    ['good', `https://${copy}good`, undefined], ['blocked', undefined, undefined],
    ['busy', undefined, 'the Internet Archive answered 503'], ['new', undefined, undefined],
    ['slow', `https://${copy}slow`, undefined],
  ]);
  assert.deepEqual(findings[0].figures, ['one 2016: net worth 53,290,120.50, assets unknown, liabilities 0.00', 'two 2016: net worth unknown, assets unknown, liabilities 0.00']);
});
