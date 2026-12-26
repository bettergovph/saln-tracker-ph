import { redirect } from 'react-router';
import type { Route } from './+types/official.$slug';
import { Header } from '../components/layout/Header';
import { Footer } from '../components/layout/Footer';
import { getArchive, readOfficials } from '../archive/archive.server';
import { PersonProfile } from '../components/PersonProfile';
import { OfficialProfile } from '../components/Officials';
import { pageMeta } from '../page-meta';
import { keep } from '../page-data';

export { headers } from '../page-data';

export function meta({ data, location, error }: Pick<Route.MetaArgs, 'data' | 'location' | 'error'>) {
  const person = data?.person?.person, official = data?.official ?? data?.legacy;
  const name = official?.name ?? person?.canonicalName;
  const slug = official?.id ?? person?.slug;
  if (error || !name || !slug) return pageMeta('Person | SALN Tracker PH', 'Browse public officials and their SALN entries.');

  let description = `View the SALN Tracker PH profile for ${name}.`;
  const reviewed = person?.eligibility === 'eligible' ? data?.person : undefined;
  if (official?.saln_records.length || reviewed?.financialSummaries.length) {
    description = `View SALN entries, declared assets, liabilities and net worth for ${name}.`;
  } else if (reviewed?.sourceDocuments.length) {
    description = `View SALN source documents for ${name}.`;
  }
  return pageMeta(`${name} | SALN Tracker PH`, description, {
    path: `/official/${encodeURIComponent(slug)}`,
    search: location.search,
  });
}
export async function loader(args: Route.LoaderArgs) {
  const profile = await loadProfile(args);
  return keep(args.request, profile);
}

async function loadProfile({ params, request }: Route.LoaderArgs) {
  const findPerson = async () => (await getArchive()).findPersonBySlug(params.slug);
  let person: Awaited<ReturnType<typeof findPerson>> | undefined;
  if (new URL(request.url).searchParams.get('view') !== 'reviewed') {
    const profiles = (await readOfficials())?.profiles;
    // The former site looked up Firestore document IDs; some stored slug fields differ.
    const slugMatches = profiles?.filter(profile => profile.slug === params.slug) ?? [];
    let official = profiles?.find(profile => profile.id === params.slug) ?? (slugMatches.length === 1 ? slugMatches[0] : undefined);
    if (!official) {
      // Only now is the reviewed Person needed, for its former identifiers.
      person = await findPerson();
      const aliases = person ? [person.person.slug, ...person.person.aliasSlugs] : [];
      const matched = profiles?.filter(profile => aliases.includes(profile.id) || aliases.includes(profile.slug)) ?? [];
      official = matched.length === 1 ? matched[0] : undefined;
    }
    if (official) {
      if (params.slug !== official.id) throw redirect(`/official/${encodeURIComponent(official.id)}${new URL(request.url).search}`, 301);
      // Until #118 closes: pages open or cached during the rename's deploy still use `legacy`.
      return { official, legacy: official };
    }
  }
  if (person === undefined) person = await findPerson();
  if (!person) throw new Response('Not Found', { status: 404 });
  if (params.slug !== person.person.slug) throw redirect(`/official/${encodeURIComponent(person.person.slug)}${new URL(request.url).search}`, 301);
  return { person };
}
export default function Person({ loaderData }: Route.ComponentProps) {
  const official = loaderData.official ?? loaderData.legacy;
  return <><Header /><main id="main-content" tabIndex={-1}>{official ? <OfficialProfile profile={official} /> : loaderData.person && <PersonProfile record={loaderData.person} />}</main><Footer /></>;
}
