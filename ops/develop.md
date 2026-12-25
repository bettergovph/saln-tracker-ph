# Isolated develop deployment

> **Status, 2026-12-12:** The redesign was released to `main` on 2026-12-08 (PR #92), and merging to `main` now deploys production. Issues #64 and #65 are closed. The paragraph below records the state before that release; the procedures remain the reference for staging.

Preparation only. The remote `develop` branch exists. The stacked PRs have not been merged. No staging Turso database, R2 bucket, private Source Tips destination or deployed revision is claimed as verified by this PR. Issue #64 stays open until its live criteria pass.

Workers Builds builds `main` as production and every other branch, including `develop`, as a non-production branch preview (see `ops/cloudflare.md`). `npm run build:develop` runs `scripts/develop-preflight.ts` before the build. The preflight reads `WORKERS_CI=1` and `WORKERS_CI_BRANCH`, skips the `main` branch and local builds, and does not restrict other branch names. When a non-production build explicitly sets `ARCHIVE_ENVIRONMENT=staging`, it validates the staging targets and credentials below.

TODO: confirm. The repository does not show which build command the Cloudflare dashboard uses for `develop`. `ops/cloudflare.md` lists `npm run build:recovery` or `npm run build`, neither of which runs the preflight. Cloudflare's per-branch variable scoping for staging, or the need for a separate staging Worker, is also unverified.

The build performs no migration, import, schema initialization, backup or object upload. A successful build does not establish that its runtime database, storage or private queue is configured.

A PR preview that sets no `ARCHIVE_ADAPTER` is built to show the saved public copy in `data/preview/`. Its reviewed views are empty and Source Tips are unavailable, because no private destination is configured there.

Set runtime values as Worker variables and secrets, and the values the preflight reads as Workers Builds build variables, in the Cloudflare dashboard. Build variables do not configure `process.env` in the running Worker. A passing build cannot prove runtime configuration. Redeploy after changing runtime variables, then run the checks below without exposing their values.

## Resource and credential inventory

Record the actual Worker name, branch preview URL, Worker version ID, deployed commit, Turso database names/hosts, R2 account/bucket and private database name/host in the private acceptance report. Compare them with production's inventory before supplying credentials. Suggested names are `saln-archive-staging`, `saln-documents-staging` and `saln-tips-staging`; names alone do not prove isolation.

| Variable | Develop value / role | Where set (TODO: confirm per-branch scoping) |
| --- | --- | --- |
| `ARCHIVE_ENVIRONMENT` | `staging` | Worker variable/secret and build variable |
| `ARCHIVE_ADAPTER`, `ARCHIVE_STORAGE` | `turso`, `r2` | Worker variable/secret and build variable |
| `TURSO_DATABASE_URL` | Reviewed staging Archive URL | Worker variable/secret and build variable |
| `TURSO_AUTH_TOKEN` | Database-specific **read-only** staging Archive token | Worker variable/secret and build variable |
| `R2_ENDPOINT`, `R2_BUCKET` | Exact reviewed staging endpoint (including jurisdiction) and bucket name | Worker variable/secret and build variable |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Object-read-only credentials restricted to that bucket | Worker variable/secret and build variable |
| `SOURCE_TIPS_DATABASE_URL` | Private staging URL, separate from Archive | Worker variable/secret and build variable |
| `SOURCE_TIPS_AUTH_TOKEN` | Separate private queue credential; restrict access to trusted reviewers and runtime | Worker variable/secret and build variable |
| `SOURCE_TIPS_RATE_LIMIT_SECRET` | Separate server-only random key, at least 32 characters, for private client rate limits | Worker variable/secret and build variable |
| `STAGING_TURSO_HOST`, `STAGING_SOURCE_TIPS_HOST` | Hosts from the reviewed staging inventory, including any custom port and matching the corresponding URLs | Build variable |
| `STAGING_R2_ENDPOINT`, `STAGING_R2_BUCKET` | Endpoint and bucket from the reviewed staging inventory, matching the runtime values | Build variable |
| `VITE_SITE_URL` | Develop branch URL, never production's URL | Build variable |

Database URLs use HTTPS or libSQL at the root path without query parameters or fragments. Omit the default TLS port 443 from the reviewed host values. Include any custom port in both the reviewed host and its database URL. URL parameters cannot supply credentials or override TLS settings.

Create the public database token with Turso's native `turso db tokens create <staging-database> --read-only`. Review native R2 token scope. The build guard compares configured targets, rejects shared public/private tokens and common leaked secret variables. It cannot establish a provider's real token grants or prove that an asserted staging host is separate from production. Live inventory and access checks are required. No secret belongs in Git, a `VITE_` variable, a report, a PR or build output.

## Deliberate staging preparation

Use a private operator shell with staging **write** credentials. Do not put those credentials in Worker or build settings. Set `STAGING_TURSO_HOST` from the reviewed staging inventory; migration and import commands require the configured database URL to match it. Run `npm run archive:migrate -- --environment staging` with `ARCHIVE_ENVIRONMENT=staging`. For Filing imports, also set `STAGING_R2_ENDPOINT` and `STAGING_R2_BUCKET`; the configured R2 endpoint and bucket must match them. These comparisons do not establish provider grants or independently prove that a declared target is separate from production.

Complete [Copy and verify](legacy-migration.md#copy-and-verify) against this same staging database, then run `data/changes/0001-copy.sql` and `data/changes/0001-check.sql` ([`differences` must be 0](data-changes.md#first-copy-change-0001)), before testing the default pages. `archive:migrate` has already created the tables, so do not run `drizzle/0008_officials.sql` by hand. Capture the public Firebase collection twice, prepare the immutable typed copy, rehearse its SQL locally, then apply it with the separate operator credential. Require the generated verification to match every typed source field and the captured profile and SALN entry counts. Replaying the same source must add no rows. Keep every `public/saln/` file at its original URL and compare its bytes. The copied records and totals do not require editorial review. An empty legacy table is not a complete staging migration.

Apply the reviewed release in the order listed in `data/release/stage-one.json`. The first two files, `data/reviewed/0001-ferdinand-marcos-jr.json` and `data/reviewed/0002-risa-hontiveros.json`, are bare Person payloads: use `npm run archive:import-person -- <file> --environment staging` for each. Use `npm run archive:import -- <manifest> [acquired-file] --environment staging` for the remaining versioned manifests. Supply exact acquired bytes for any Filing manifests, with `ARCHIVE_STORAGE=r2`. Repeat the same commands in the same order and require verified `unchanged` results. Export with `npm run archive:export -- <private-output-directory>`. Initialize the private queue separately as described in [source-tips.md](source-tips.md).

Record the exact applied migration ledger, ordered manifest IDs/digests and resource identifiers. Verify checksums and counts before deploying. Restore the public read-only credentials for runtime. These operations never run in a build. This PR does not grant deployment or import approval.

## Runtime checks

Check the copied records on `/` and every original profile URL against the capture. Verify that `/people` redirects to `/` and retains a search query. Check totals, items, dates, source links and original `/saln/...` file bytes. Check secondary document routes separately, including reviewed Person aliases and any acquired `/documents/<sha256>` routes. Also check `/source-tip`, `/about`, `/resources` and unknown-route 404. `/data/archive.json` and `/data/source-checksums.json` redirect to the fixed release selected in `data/release/public-snapshot.json`. The files live at `/data/<version>/archive.json` and `/data/<version>/source-checksums.json`. Use that same version for both downloads. Imports cannot change these files. The live Turso Archive can have additional records awaiting the next release export.

After the approved reviewed-Archive import, export its public pair with `archive:export -- public/data`, check the exported version, and update the selector in the release PR. Commit both public files with that selector. Retain older version directories. The build validates every retained pair and its digest using local files only. Workers static assets and local Vite serve the version paths as static files, including HEAD and conditional requests, without Archive queries. The checked-in baseline contains 27 reviewed People and no release-approved Source Documents. It is separate from the full legacy copy. Future publication as reviewed Source Documents needs source evidence and R2 mappings; it does not block keeping the original PDFs available.

Observe browser traffic and verify no Firebase calls. Verify keyboard and narrow-screen journeys. Record exact deployed SHA, migration head, manifest sequence, snapshot version and staging IDs. User acceptance belongs to #65. Do not promote to main from a successful build alone.

Sources: [Turso read-only tokens](https://docs.turso.tech/cli/db/tokens/create).
