import type { Route } from './+types/home';
import { Header } from '../components/layout/Header';
import { getArchive, readOfficials } from '../archive/archive.server';
import { ArchiveHome } from '../components/ArchiveHome';
import { OfficialsDirectory } from '../components/Officials';
import { redirect } from 'react-router';
import { filterOfficials, hasOfficialsFilters, officialsDirectoryFilters, officialsDirectoryOptions } from '../archive/officials-directory';
import { pageMeta } from '../page-meta';
import { Streamed } from '../components/Loading';
import { directVisit, keep, stream } from '../page-data';

export { headers } from '../page-data';

export function meta({ data, location, error }: Pick<Route.MetaArgs, 'data' | 'location' | 'error'>) {
  const query = data?.query;
  const title = query ? `Find ${query} | SALN Tracker PH` : 'SALN Tracker PH | Declared assets and net worth';
  const description = 'Explore public officials and their declared assets, liabilities and net worth. Browse SALN entries and sources by year.';
  if (query || (data?.filters && hasOfficialsFilters(data.filters))) return [...pageMeta(title, description), { name: 'robots', content: 'noindex,follow' }];
  return pageMeta(title, description, data && !error ? { path: '/', search: location.search } : undefined);
}
export async function loader({ request }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams, view = params.get('view');
  const filters = officialsDirectoryFilters(params);
  const query = filters.q;
  if (params.getAll('view').length > 1 || (view !== null && view !== 'reviewed')) throw new Response('Invalid search', { status: 400 });
  const read = async () => {
    if (view !== 'reviewed') {
      const all = await readOfficials();
      if (all) {
        // Send only what the cards show. A profile page reads its own full entries.
        const officials = { profiles: filterOfficials(all.profiles, filters).map(profile => ({
          ...profile, saln_records: profile.saln_records.map(({ year, total_assets, total_liabilities, net_worth }) => ({ year, total_assets, total_liabilities, net_worth })),
        })) };
        // Until #118 closes: pages open or cached during the rename's deploy still use `legacy`.
        return { officials, legacy: officials, options: officialsDirectoryOptions(all.profiles) };
      }
    }
    if (query || filters.year) {
      const search = new URLSearchParams();
      if (query) search.set('q', query);
      if (filters.year) search.set('year', filters.year);
      search.set('view', 'reviewed');
      throw redirect(`/people?${search}`);
    }
    return { archive: await (await getArchive()).readHome() };
  };
  // A search may redirect, so only the plain page streams.
  const records = read();
  return keep(request, { query, filters, records: directVisit(request) && !hasOfficialsFilters(filters) && view !== 'reviewed' ? stream(records) : await records });
}
export default function Home({ loaderData }: Route.ComponentProps) {
  return <>
    <Header />
    <Streamed records={loaderData.records} hero>
      {records => {
        const officials = records.officials ?? records.legacy;
        return officials ? <OfficialsDirectory data={officials} query={loaderData.query} filters={loaderData.filters} options={records.options} /> : records.archive && <ArchiveHome data={records.archive} />;
      }}
    </Streamed>
  </>;
}
