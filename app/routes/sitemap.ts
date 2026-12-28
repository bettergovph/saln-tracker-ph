import { readOfficials } from '../archive/archive.server';
import { origin } from '../page-meta';

/** Lists the public pages and every current profile address for search engines. */
export async function loader() {
  const officials = await readOfficials();
  const paths = ['/', '/about', '/resources', ...(officials?.profiles ?? []).map(({ id }) => `/official/${encodeURIComponent(id)}`)];
  const urls = paths.map(path => `  <url><loc>${origin}${path}</loc></url>\n`).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=3600' },
  });
}
