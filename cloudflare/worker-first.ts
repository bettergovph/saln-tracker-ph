import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Workers static assets cannot hold files over 25 MiB. The build splits those PDFs and the Worker serves them.
const limit = 25 * 1024 * 1024;

function hasOversizedPdf(dir: string): boolean {
  return readdirSync(dir, { withFileTypes: true }).some(entry => entry.isDirectory() ? hasOversizedPdf(join(dir, entry.name)) : entry.name.endsWith('.pdf') && statSync(join(dir, entry.name)).size > limit);
}

/**
 * Pages run the Worker first so it can redirect HTTP to HTTPS. Static folders skip it and stay free.
 * A path under a "!" entry never reaches the Worker, even when no file exists there, so a folder holding an oversized PDF stays out of the list.
 */
export function runWorkerFirst(saln = 'public/saln') {
  const folders = readdirSync(saln, { withFileTypes: true }).filter(entry => entry.isDirectory() && !hasOversizedPdf(join(saln, entry.name))).map(entry => `/saln/${entry.name}`);
  // Every page load asks for these again, so they skip the Worker too.
  const icons = ['/favicon*', '/bettergov-logo-*', '/apple-touch-icon.png', '/site.webmanifest', '/web-app-manifest-*'].map(path => `!${path}`);
  return ['/*', ...['/assets', '/officials', '/resource_images', ...folders].map(folder => `!${folder}/*`), ...icons];
}
