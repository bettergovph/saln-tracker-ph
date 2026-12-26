# Saved public data for previews

`officials.json` is a copy of the officials and SALN entries that the live Home page sends to every visitor. `capturedAt` is when it was saved. It contains no private submissions or credentials.

PR previews, local previews (`ARCHIVE_ENVIRONMENT=preview` and `ARCHIVE_ADAPTER=local`) and the recovery build show this copy instead of reading the database, so it goes out of date when the live data changes. After a large [data change](../../ops/data-changes.md), refresh it and commit the result:

```bash
npm run archive:refresh-preview
```

This reads only the public site. It does not touch a database, the Reviewed Archive or Source Tips. The fixed October 2026 [test baseline](../../tests/fixtures/README.md) is separate and stays as it is.
