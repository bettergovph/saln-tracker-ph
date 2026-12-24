CREATE TABLE `asset` (
	`saln_id` integer NOT NULL,
	`ordinal` integer NOT NULL,
	`description` text,
	`value` real,
	`source` text,
	PRIMARY KEY(`saln_id`, `ordinal`),
	FOREIGN KEY (`saln_id`) REFERENCES `saln`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "asset_value" CHECK(typeof("asset"."value") in ('real','null')),
	CONSTRAINT "asset_ordinal" CHECK(typeof("asset"."ordinal") = 'integer' and "asset"."ordinal" >= 1)
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY NOT NULL,
	`changed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`action` text NOT NULL,
	`old_values` text,
	`new_values` text,
	`note` text,
	CONSTRAINT "audit_log_action" CHECK("audit_log"."action" in ('insert','update','delete'))
);
--> statement-breakpoint
CREATE TABLE `document_path` (
	`path` text PRIMARY KEY NOT NULL,
	`source_document_id` text NOT NULL,
	`sha256` text NOT NULL,
	`manifest_id` text NOT NULL,
	FOREIGN KEY (`source_document_id`) REFERENCES `source_documents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`manifest_id`) REFERENCES `manifest_applications`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `liability` (
	`saln_id` integer NOT NULL,
	`ordinal` integer NOT NULL,
	`creditor` text,
	`nature` text,
	`balance` real,
	PRIMARY KEY(`saln_id`, `ordinal`),
	FOREIGN KEY (`saln_id`) REFERENCES `saln`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "liability_balance" CHECK(typeof("liability"."balance") in ('real','null')),
	CONSTRAINT "liability_ordinal" CHECK(typeof("liability"."ordinal") = 'integer' and "liability"."ordinal" >= 1)
);
--> statement-breakpoint
CREATE TABLE `official` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`status` text,
	CONSTRAINT "official_name_present" CHECK(length(trim("official"."name")) > 0),
	CONSTRAINT "official_status" CHECK("official"."status" in ('active','inactive'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `official_slug_unique` ON `official` (`slug`);--> statement-breakpoint
CREATE TABLE `position` (
	`id` integer PRIMARY KEY NOT NULL,
	`official_id` text NOT NULL,
	`title` text NOT NULL,
	`agency` text,
	`term_start` text,
	`term_end` text,
	`is_latest` integer NOT NULL,
	`source_url` text,
	`source_description` text,
	FOREIGN KEY (`official_id`) REFERENCES `official`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "position_title" CHECK(length(trim("position"."title")) > 0 and "position"."title" not like 'Former %'),
	CONSTRAINT "position_is_latest" CHECK("position"."is_latest" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `position_one_latest` ON `position` (`official_id`) WHERE is_latest = 1;--> statement-breakpoint
CREATE INDEX `position_official` ON `position` (`official_id`);--> statement-breakpoint
CREATE TABLE `saln` (
	`id` integer PRIMARY KEY NOT NULL,
	`official_id` text NOT NULL,
	`ordinal` integer NOT NULL,
	`year` integer NOT NULL,
	`total_assets` real,
	`total_liabilities` real,
	`net_worth` real,
	`date_filed` text,
	`status` text,
	`source_url` text,
	`source_description` text,
	FOREIGN KEY (`official_id`) REFERENCES `official`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "saln_ordinal_positive" CHECK(typeof("saln"."ordinal") = 'integer' and "saln"."ordinal" >= 1),
	CONSTRAINT "saln_year" CHECK(typeof("saln"."year") = 'integer'),
	CONSTRAINT "saln_amounts" CHECK(typeof("saln"."total_assets") in ('real','null') and typeof("saln"."total_liabilities") in ('real','null') and typeof("saln"."net_worth") in ('real','null'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `saln_ordinal` ON `saln` (`official_id`,`ordinal`);--> statement-breakpoint
INSERT INTO `document_path` (`path`, `source_document_id`, `sha256`, `manifest_id`) SELECT `path`, `source_document_id`, `sha256`, `manifest_id` FROM `legacy_documents`;--> statement-breakpoint
CREATE TRIGGER official_insert_audit AFTER INSERT ON official BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('official', new.id, 'insert', NULL, json_object('id', new.id, 'slug', new.slug, 'name', new.name, 'status', new.status)); END;--> statement-breakpoint
CREATE TRIGGER official_update_audit AFTER UPDATE ON official BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('official', new.id, 'update', json_object('id', old.id, 'slug', old.slug, 'name', old.name, 'status', old.status), json_object('id', new.id, 'slug', new.slug, 'name', new.name, 'status', new.status)); END;--> statement-breakpoint
CREATE TRIGGER official_delete_audit AFTER DELETE ON official BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('official', old.id, 'delete', json_object('id', old.id, 'slug', old.slug, 'name', old.name, 'status', old.status), NULL); END;--> statement-breakpoint
CREATE TRIGGER position_insert_audit AFTER INSERT ON position BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('position', new.id, 'insert', NULL, json_object('id', new.id, 'official_id', new.official_id, 'title', new.title, 'agency', new.agency, 'term_start', new.term_start, 'term_end', new.term_end, 'is_latest', new.is_latest, 'source_url', new.source_url, 'source_description', new.source_description)); END;--> statement-breakpoint
CREATE TRIGGER position_update_audit AFTER UPDATE ON position BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('position', new.id, 'update', json_object('id', old.id, 'official_id', old.official_id, 'title', old.title, 'agency', old.agency, 'term_start', old.term_start, 'term_end', old.term_end, 'is_latest', old.is_latest, 'source_url', old.source_url, 'source_description', old.source_description), json_object('id', new.id, 'official_id', new.official_id, 'title', new.title, 'agency', new.agency, 'term_start', new.term_start, 'term_end', new.term_end, 'is_latest', new.is_latest, 'source_url', new.source_url, 'source_description', new.source_description)); END;--> statement-breakpoint
CREATE TRIGGER position_delete_audit AFTER DELETE ON position BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('position', old.id, 'delete', json_object('id', old.id, 'official_id', old.official_id, 'title', old.title, 'agency', old.agency, 'term_start', old.term_start, 'term_end', old.term_end, 'is_latest', old.is_latest, 'source_url', old.source_url, 'source_description', old.source_description), NULL); END;--> statement-breakpoint
CREATE TRIGGER saln_insert_audit AFTER INSERT ON saln BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('saln', new.id, 'insert', NULL, json_object('id', new.id, 'official_id', new.official_id, 'ordinal', new.ordinal, 'year', new.year, 'total_assets', new.total_assets, 'total_liabilities', new.total_liabilities, 'net_worth', new.net_worth, 'date_filed', new.date_filed, 'status', new.status, 'source_url', new.source_url, 'source_description', new.source_description)); END;--> statement-breakpoint
CREATE TRIGGER saln_update_audit AFTER UPDATE ON saln BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('saln', new.id, 'update', json_object('id', old.id, 'official_id', old.official_id, 'ordinal', old.ordinal, 'year', old.year, 'total_assets', old.total_assets, 'total_liabilities', old.total_liabilities, 'net_worth', old.net_worth, 'date_filed', old.date_filed, 'status', old.status, 'source_url', old.source_url, 'source_description', old.source_description), json_object('id', new.id, 'official_id', new.official_id, 'ordinal', new.ordinal, 'year', new.year, 'total_assets', new.total_assets, 'total_liabilities', new.total_liabilities, 'net_worth', new.net_worth, 'date_filed', new.date_filed, 'status', new.status, 'source_url', new.source_url, 'source_description', new.source_description)); END;--> statement-breakpoint
CREATE TRIGGER saln_delete_audit AFTER DELETE ON saln BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('saln', old.id, 'delete', json_object('id', old.id, 'official_id', old.official_id, 'ordinal', old.ordinal, 'year', old.year, 'total_assets', old.total_assets, 'total_liabilities', old.total_liabilities, 'net_worth', old.net_worth, 'date_filed', old.date_filed, 'status', old.status, 'source_url', old.source_url, 'source_description', old.source_description), NULL); END;--> statement-breakpoint
CREATE TRIGGER asset_insert_audit AFTER INSERT ON asset BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('asset', new.saln_id || '/' || new.ordinal, 'insert', NULL, json_object('saln_id', new.saln_id, 'ordinal', new.ordinal, 'description', new.description, 'value', new.value, 'source', new.source)); END;--> statement-breakpoint
CREATE TRIGGER asset_update_audit AFTER UPDATE ON asset BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('asset', new.saln_id || '/' || new.ordinal, 'update', json_object('saln_id', old.saln_id, 'ordinal', old.ordinal, 'description', old.description, 'value', old.value, 'source', old.source), json_object('saln_id', new.saln_id, 'ordinal', new.ordinal, 'description', new.description, 'value', new.value, 'source', new.source)); END;--> statement-breakpoint
CREATE TRIGGER asset_delete_audit AFTER DELETE ON asset BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('asset', old.saln_id || '/' || old.ordinal, 'delete', json_object('saln_id', old.saln_id, 'ordinal', old.ordinal, 'description', old.description, 'value', old.value, 'source', old.source), NULL); END;--> statement-breakpoint
CREATE TRIGGER liability_insert_audit AFTER INSERT ON liability BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('liability', new.saln_id || '/' || new.ordinal, 'insert', NULL, json_object('saln_id', new.saln_id, 'ordinal', new.ordinal, 'creditor', new.creditor, 'nature', new.nature, 'balance', new.balance)); END;--> statement-breakpoint
CREATE TRIGGER liability_update_audit AFTER UPDATE ON liability BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('liability', new.saln_id || '/' || new.ordinal, 'update', json_object('saln_id', old.saln_id, 'ordinal', old.ordinal, 'creditor', old.creditor, 'nature', old.nature, 'balance', old.balance), json_object('saln_id', new.saln_id, 'ordinal', new.ordinal, 'creditor', new.creditor, 'nature', new.nature, 'balance', new.balance)); END;--> statement-breakpoint
CREATE TRIGGER liability_delete_audit AFTER DELETE ON liability BEGIN INSERT INTO audit_log (table_name, row_id, action, old_values, new_values) VALUES ('liability', old.saln_id || '/' || old.ordinal, 'delete', json_object('saln_id', old.saln_id, 'ordinal', old.ordinal, 'creditor', old.creditor, 'nature', old.nature, 'balance', old.balance), NULL); END;--> statement-breakpoint
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'The audit log cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER audit_log_note_only BEFORE UPDATE ON audit_log WHEN old.note IS NOT NULL OR new.id IS NOT old.id OR new.changed_at IS NOT old.changed_at OR new.table_name IS NOT old.table_name OR new.row_id IS NOT old.row_id OR new.action IS NOT old.action OR new.old_values IS NOT old.old_values OR new.new_values IS NOT old.new_values BEGIN SELECT RAISE(ABORT, 'Only an empty note can be filled in'); END;--> statement-breakpoint
CREATE TRIGGER audit_log_no_replace BEFORE INSERT ON audit_log WHEN EXISTS (SELECT 1 FROM audit_log WHERE id = new.id) BEGIN SELECT RAISE(ABORT, 'An audit log row cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER official_insert_no_replace BEFORE INSERT ON official WHEN EXISTS (SELECT 1 FROM official WHERE id = new.id OR slug = new.slug) BEGIN SELECT RAISE(ABORT, 'This official row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER official_update_no_replace BEFORE UPDATE ON official WHEN EXISTS (SELECT 1 FROM official WHERE id <> old.id AND (id = new.id OR slug = new.slug)) BEGIN SELECT RAISE(ABORT, 'This official row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER position_insert_no_replace BEFORE INSERT ON position WHEN EXISTS (SELECT 1 FROM position WHERE id = new.id OR (new.is_latest = 1 AND is_latest = 1 AND official_id = new.official_id)) BEGIN SELECT RAISE(ABORT, 'This position row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER position_update_no_replace BEFORE UPDATE ON position WHEN EXISTS (SELECT 1 FROM position WHERE id <> old.id AND (id = new.id OR (new.is_latest = 1 AND is_latest = 1 AND official_id = new.official_id))) BEGIN SELECT RAISE(ABORT, 'This position row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER saln_insert_no_replace BEFORE INSERT ON saln WHEN EXISTS (SELECT 1 FROM saln WHERE id = new.id OR (official_id = new.official_id AND ordinal = new.ordinal)) BEGIN SELECT RAISE(ABORT, 'This saln row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER saln_update_no_replace BEFORE UPDATE ON saln WHEN EXISTS (SELECT 1 FROM saln WHERE id <> old.id AND (id = new.id OR (official_id = new.official_id AND ordinal = new.ordinal))) BEGIN SELECT RAISE(ABORT, 'This saln row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER asset_insert_no_replace BEFORE INSERT ON asset WHEN EXISTS (SELECT 1 FROM asset WHERE saln_id = new.saln_id AND ordinal = new.ordinal) BEGIN SELECT RAISE(ABORT, 'This asset row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER asset_update_no_replace BEFORE UPDATE ON asset WHEN EXISTS (SELECT 1 FROM asset WHERE NOT (saln_id = old.saln_id AND ordinal = old.ordinal) AND (saln_id = new.saln_id AND ordinal = new.ordinal)) BEGIN SELECT RAISE(ABORT, 'This asset row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER liability_insert_no_replace BEFORE INSERT ON liability WHEN EXISTS (SELECT 1 FROM liability WHERE saln_id = new.saln_id AND ordinal = new.ordinal) BEGIN SELECT RAISE(ABORT, 'This liability row already exists and cannot be replaced'); END;--> statement-breakpoint
CREATE TRIGGER liability_update_no_replace BEFORE UPDATE ON liability WHEN EXISTS (SELECT 1 FROM liability WHERE NOT (saln_id = old.saln_id AND ordinal = old.ordinal) AND (saln_id = new.saln_id AND ordinal = new.ordinal)) BEGIN SELECT RAISE(ABORT, 'This liability row already exists and cannot be replaced'); END;