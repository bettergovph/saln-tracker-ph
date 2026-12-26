# The Firebase copy

A record of the finished move from Firebase to Turso. The default pages now read ordinary tables: see [changing the default pages' data](data-changes.md).

Every public Firebase profile and nested SALN entry was copied as-is into hosted Turso, including original totals, item arrays, dates, statuses, source links and unknown fields. Editorial review did not gate the copy or its display. No automatic name match, date inference, total recalculation or evidence promotion was part of it. Profiles with absent or non-array SALN fields were kept too; SQL entry counts include array entries only. The saved copy stays in `legacy_firestore_captures`, with the `legacy_officials` and `legacy_saln_records` views.

The 18 October 2026 comparison found 49 profiles and 129 SALN entries. Every typed field matched the selected hosted database, and all 51 Git-held PDFs matched their original bytes. The public Firebase collection was the application's data source; this comparison does not claim a backup of the entire Firebase project.

The capture and audit commands were removed on 27 December 2026 (issue #67). If the complete Firestore database must be exported before anyone deletes it, restore them from commit `3a7c6ab`: `scripts/firebase-capture.ts`, `scripts/firebase-audit.ts`, `scripts/firebase-client.ts`, `tests/firebase-audit.test.ts`, and the `firebase` and `firebase-admin` packages. No complete export is recorded.

Keep raw captures, generated SQL, database backups and credentials private and out of Git. The public pages select only known public fields; they never send raw capture metadata or private fields to the browser. Missing values remain unknown, and source URLs keep their original meaning. Keep all `public/saln/` files at their existing URLs.
