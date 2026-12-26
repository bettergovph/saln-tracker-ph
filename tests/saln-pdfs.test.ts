import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

const repository = new URL('../', import.meta.url);

test('the 51 original SALN PDFs keep the paths and bytes recorded in the October 2026 audit', async () => {
  const { pdfs } = JSON.parse(await readFile(new URL('data/audits/legacy-2026-10-02/audit.json', repository), 'utf8')) as { pdfs: { path: string; byteSize: number; sha256: string }[] };
  assert.equal(pdfs.length, 51);
  // Summary tables and redacted filings have their own catalogs and checksums.
  const files = (await readdir(new URL('public/saln/', repository), { recursive: true })).filter(file => /\.pdf$/i.test(file) && !/^(summaries|redacted)\//.test(file));
  assert.deepEqual(files.map(file => `public/saln/${file}`).sort(), pdfs.map(pdf => pdf.path).sort());
  for (const { path, byteSize, sha256 } of pdfs) {
    const bytes = await readFile(new URL(path, repository));
    assert.deepEqual({ byteSize: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }, { byteSize, sha256 }, path);
  }
});
