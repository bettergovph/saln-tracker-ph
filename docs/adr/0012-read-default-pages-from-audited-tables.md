# Read the default pages from tables with an audit log

Decided on 25 December 2026. The default pages read ordinary tables (`official`, `position`, `saln`, `asset`, `liability`) instead of one JSON value holding the whole preserved copy, so that a single value can be added or corrected. Triggers record every change in `audit_log`, which cannot be deleted. Changes are numbered SQL files that name their source; see [data changes](../../ops/data-changes.md).

This replaces the part of ADR 0011 under which the default view reads the preserved Turso copy. The copy stays in place, untouched, and supplied the first contents of the tables. ADR 0008 and ADR 0010 still govern reviewed facts: nothing in these tables becomes a reviewed fact or changes the Public Data Snapshot.

The code and guides no longer use the word "legacy" for these records; it remains only where renaming would break checksums, applied data or outside links (such as the `legacy_*` tables, applied SQL and manifests, the saved audit report and old web anchors) and in earlier decision records.
