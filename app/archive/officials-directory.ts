import type { ListedOfficial } from '../db/officials.server';
import { searchText } from './directory';

export const officialBranchNames = new Map([
  ['EXECUTIVE', 'Executive Branch'],
  ['LEGISLATIVE', 'Legislative Branch'],
  ['CONSTITUTIONAL_COMMISSION', 'Constitutional Commissions'],
  ['JUDICIARY', 'Judiciary'],
]);

export const officialStatusNames = new Map([
  ['active', 'Current officials'],
  ['inactive', 'Former officials'],
]);

export type OfficialsDirectoryFilters = { q: string; branch: string; status: string; year: string };

type Option = { value: string; label: string };
export type OfficialsDirectoryOptions = Record<'branch' | 'status' | 'year', Option[]>;

const reportingYear = /^(?!0000)\d{4}$/;

// Reserve an option for empty or missing fields while retaining exact recorded values.
function recordedValue(value: string | null) {
  return !value || value.startsWith('~') ? `~${value ?? ''}` : value;
}

export function officialsDirectoryFilters(params: URLSearchParams): OfficialsDirectoryFilters {
  const keys = ['q', 'branch', 'status', 'year'] as const;
  const q = (params.get('q') ?? '').trim();
  const branch = params.get('branch') ?? '';
  const status = params.get('status') ?? '';
  const year = params.get('year') ?? '';
  if (keys.some(key => params.getAll(key).length > 1) || q.length > 128 || (year && !reportingYear.test(year))) {
    throw new Response('Invalid search', { status: 400 });
  }
  return { q, branch, status, year };
}

export function hasOfficialsFilters(filters: OfficialsDirectoryFilters) {
  return Boolean(filters.q || filters.branch || filters.status || filters.year);
}

export function officialsDirectoryOptions(profiles: ListedOfficial[]): OfficialsDirectoryOptions {
  const branch = new Map<string, string>();
  const status = new Map<string, string>();
  const years = new Set<number>();
  for (const profile of profiles) {
    branch.set(recordedValue(profile.agency), officialBranchNames.get(profile.agency ?? '') ?? (profile.agency || 'Agency not recorded'));
    status.set(recordedValue(profile.status), officialStatusNames.get(profile.status ?? '') ?? (profile.status ? `Recorded status ${profile.status}` : 'Status not recorded'));
    for (const entry of profile.saln_records) {
      if (reportingYear.test(String(entry.year))) years.add(entry.year);
    }
  }
  const byLabel = (options: Map<string, string>) => [...options]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en-PH'));
  return {
    branch: byLabel(branch),
    status: byLabel(status),
    year: [...years].sort((a, b) => b - a).map(year => ({ value: String(year), label: String(year) })),
  };
}

export function filterOfficials(profiles: ListedOfficial[], filters: OfficialsDirectoryFilters) {
  const query = searchText(filters.q);
  return profiles.filter(profile => (
    (!filters.branch || recordedValue(profile.agency) === filters.branch)
    && (!filters.status || recordedValue(profile.status) === filters.status)
    && (!filters.year || profile.saln_records.some(entry => String(entry.year) === filters.year))
    && (!query || [profile.name, profile.position, profile.agency].some(value => value && searchText(value).includes(query)))
  ));
}
