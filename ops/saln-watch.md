# SALN watch

A daily GitHub Actions job (`.github/workflows/saln-watch.yml`, every day at 09:00 Manila time) that looks for news of new SALN releases by any public official and opens one issue per story, labelled `saln-watch`.

- **What it reads:** one Google News feed for "SALN", keeping headlines from the last 3 days that mention a SALN and a release word (release, made public, bares, reveal, richest, net worth).
- **Read-only:** it never changes the site, the database or the data files. A headline is not a verified filing: read the source, then change the archive through the usual reviewed route.
- **No repeats:** each issue carries a hidden `saln-watch:` key, and a story that already has an issue (open or closed) is skipped. At most 5 issues open per run, and the rest wait for the next day's run.
- **No packages:** the job runs the script with Node alone and checks out only `scripts/`, so keep npm packages and app imports out of it.
- **Failures:** if the feed is unreachable the run fails, so it shows red in Actions.

Try it without opening issues: `npm run watch:saln -- --dry-run`, or run the workflow by hand with "Print the leads without opening issues" ticked.
