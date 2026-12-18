-- Rules the database itself enforces: no deletes, automatic change history,
-- non-overlapping periods, and the shape of the legacy (old app) tables.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Nothing is deleted: records are archived. Applies to every core and audit table.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION core.forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'records in %.% are never deleted; archive instead', TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION core.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Change history. The trigger runs as the table owner, so the app role needs
-- no rights on audit.change_log beyond SELECT. Who: app.user_id; how: app.source.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit.log_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  src text := coalesce(nullif(current_setting('app.source', true), ''), 'system');
  ignored text[] := ARRAY['updated_at', 'created_at', 'failed_attempts', 'locked_until', 'totp_last_step'];
  secret text[] := ARRAY['password_hash', 'totp_secret', 'token_hash'];
  diff jsonb := '{}'::jsonb;
  o jsonb;
  n jsonb := to_jsonb(NEW);
  k text;
  act text;
BEGIN
  IF src = 'app' AND actor IS NULL THEN
    RAISE EXCEPTION 'change to %.% has no signed-in user', TG_TABLE_SCHEMA, TG_TABLE_NAME USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    act := 'create';
    FOR k IN SELECT jsonb_object_keys(n) LOOP
      IF NOT (k = ANY(ignored)) AND jsonb_typeof(n -> k) <> 'null' THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('old', NULL, 'new', n -> k));
      END IF;
    END LOOP;
  ELSE
    o := to_jsonb(OLD);
    FOR k IN SELECT jsonb_object_keys(n) LOOP
      IF NOT (k = ANY(ignored)) AND (o -> k) IS DISTINCT FROM (n -> k) THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('old', o -> k, 'new', n -> k));
      END IF;
    END LOOP;
    IF diff = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
    act := CASE
      WHEN jsonb_typeof(o -> 'archived_at') = 'null' AND jsonb_typeof(n -> 'archived_at') <> 'null' THEN 'archive'
      WHEN jsonb_typeof(o -> 'archived_at') <> 'null' AND jsonb_typeof(n -> 'archived_at') = 'null' THEN 'restore'
      ELSE 'update'
    END;
  END IF;
  FOREACH k IN ARRAY secret LOOP
    IF diff ? k THEN
      diff := jsonb_set(diff, ARRAY[k], '{"old":"***","new":"***"}'::jsonb);
    END IF;
  END LOOP;
  INSERT INTO audit.change_log (actor_user_id, source, table_name, record_id, action, changes, tx_id)
  VALUES (actor, src, TG_TABLE_NAME, n ->> 'id', act, diff, txid_current()::text);
  RETURN NULL;
END $$;
--> statement-breakpoint

-- Nobody changes history, the owner included.
CREATE OR REPLACE FUNCTION audit.forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'change history cannot be changed or deleted' USING ERRCODE = 'P0001';
END $$;
--> statement-breakpoint
CREATE TRIGGER change_log_immutable BEFORE UPDATE OR DELETE ON audit.change_log
  FOR EACH ROW EXECUTE FUNCTION audit.forbid_change();
--> statement-breakpoint
CREATE TRIGGER change_log_no_truncate BEFORE TRUNCATE ON audit.change_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change();
--> statement-breakpoint
CREATE TRIGGER legacy_changes_immutable BEFORE UPDATE OR DELETE ON audit.legacy_changes
  FOR EACH ROW EXECUTE FUNCTION audit.forbid_change();
--> statement-breakpoint
CREATE TRIGGER legacy_changes_no_truncate BEFORE TRUNCATE ON audit.legacy_changes
  FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_change();
--> statement-breakpoint

-- Attach the standard triggers to every core table.
DO $$
DECLARE
  t text;
  not_audited text[] := ARRAY['sessions', 'sign_in_events', 'import_runs', 'import_findings'];
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'core' LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.forbid_delete()', t || '_no_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON core.%I FOR EACH STATEMENT EXECUTE FUNCTION core.forbid_delete()', t || '_no_truncate', t);
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'core' AND table_name = t AND column_name = 'updated_at') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at()', t || '_touch', t);
    END IF;
    IF NOT (t = ANY(not_audited)) THEN
      EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION audit.log_change()', t || '_audit', t);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Periods never overlap.
-- ---------------------------------------------------------------------------
ALTER TABLE core.investor_shares ADD CONSTRAINT investor_shares_no_overlap
  EXCLUDE USING gist (investor_id WITH =, company_id WITH =, daterange(valid_from, valid_to) WITH &&)
  WHERE (archived_at IS NULL);
--> statement-breakpoint
ALTER TABLE core.company_details ADD CONSTRAINT company_details_no_overlap
  EXCLUDE USING gist (company_id WITH =, daterange(valid_from, valid_to) WITH &&)
  WHERE (archived_at IS NULL);
--> statement-breakpoint
ALTER TABLE core.company_bank_accounts ADD CONSTRAINT company_bank_accounts_no_overlap
  EXCLUDE USING gist (company_id WITH =, account_number WITH =, daterange(valid_from, valid_to) WITH &&)
  WHERE (archived_at IS NULL);
--> statement-breakpoint
ALTER TABLE core.settings ADD CONSTRAINT settings_no_overlap
  EXCLUDE USING gist (key WITH =, scope_type WITH =, (coalesce(scope_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =, daterange(valid_from, valid_to) WITH &&)
  WHERE (archived_at IS NULL);
--> statement-breakpoint

-- Investors' shares in one company never add up to more than 100% on any day.
-- Checked at commit, so closing one share and opening the next in one step works.
CREATE OR REPLACE FUNCTION core.check_share_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bad record;
BEGIN
  SELECT d.day, sum(s.share_percent) AS total INTO bad
  FROM (SELECT valid_from AS day FROM core.investor_shares WHERE company_id = NEW.company_id AND archived_at IS NULL) d
  JOIN core.investor_shares s
    ON s.company_id = NEW.company_id AND s.archived_at IS NULL
   AND s.valid_from <= d.day AND (s.valid_to IS NULL OR s.valid_to > d.day)
  GROUP BY d.day
  HAVING sum(s.share_percent) > 100
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'investor shares in one company add up to % percent on %', bad.total, bad.day USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER investor_shares_total AFTER INSERT OR UPDATE ON core.investor_shares
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.check_share_total();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Catalog units: every item has its base unit with factor 1, and the base unit is fixed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION core.item_base_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO core.item_units (item_id, unit, factor) VALUES (NEW.id, NEW.base_unit, 1)
  ON CONFLICT (item_id, unit) DO NOTHING;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER items_base_unit AFTER INSERT ON core.items FOR EACH ROW EXECUTE FUNCTION core.item_base_unit();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core.item_base_unit_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base_unit IS DISTINCT FROM OLD.base_unit THEN
    RAISE EXCEPTION 'an item''s base unit cannot change once set' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER items_base_unit_fixed BEFORE UPDATE ON core.items FOR EACH ROW EXECUTE FUNCTION core.item_base_unit_fixed();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core.item_unit_base_factor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM core.items i WHERE i.id = NEW.item_id AND i.base_unit = NEW.unit) AND NEW.factor <> 1 THEN
    RAISE EXCEPTION 'the base unit converts with factor 1' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.factor <> OLD.factor THEN
    RAISE EXCEPTION 'a unit conversion is fixed once set; archive it and add a new one' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER item_units_base_factor BEFORE INSERT OR UPDATE ON core.item_units FOR EACH ROW EXECUTE FUNCTION core.item_unit_base_factor();
--> statement-breakpoint

-- Archiving the base unit's row would leave the item without a conversion.
CREATE OR REPLACE FUNCTION core.item_units_keep_base() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL AND EXISTS (SELECT 1 FROM core.items i WHERE i.id = NEW.item_id AND i.base_unit = NEW.unit) THEN
    RAISE EXCEPTION 'the base unit of an item cannot be archived' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER item_units_keep_base BEFORE UPDATE ON core.item_units FOR EACH ROW EXECUTE FUNCTION core.item_units_keep_base();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Legacy area: one table per old data type, all of the same shape.
-- The nightly copy calls this to get (and if needed create) a type's table.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION legacy.ensure_table(p_type text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  tbl text;
BEGIN
  SELECT table_name INTO tbl FROM legacy.registry WHERE type = p_type;
  IF tbl IS NULL THEN
    tbl := 't_' || left(trim(both '_' from regexp_replace(lower(p_type), '[^a-z0-9]+', '_', 'g')), 48);
    IF tbl = 't_' OR EXISTS (SELECT 1 FROM legacy.registry WHERE table_name = tbl) THEN
      tbl := tbl || '_' || left(md5(p_type), 8);
    END IF;
    INSERT INTO legacy.registry (type, table_name) VALUES (p_type, tbl);
  END IF;
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS legacy.%I (
       old_id text PRIMARY KEY,
       data jsonb NOT NULL,
       row_hash text NOT NULL,
       first_seen_run uuid NOT NULL,
       last_seen_run uuid NOT NULL,
       changed_run uuid NOT NULL,
       removed_in_run uuid
     )', tbl);
  RETURN tbl;
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Rights for the app's own database role, if it exists (created by the server setup).
-- The app can read and write core and legacy, read the history, and never write it directly.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enersi_app') THEN
    GRANT USAGE ON SCHEMA core, legacy, audit TO enersi_app;
    GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA core TO enersi_app;
    GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA legacy TO enersi_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA audit TO enersi_app;
    GRANT INSERT ON audit.legacy_changes TO enersi_app;
    GRANT EXECUTE ON FUNCTION legacy.ensure_table(text) TO enersi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA core GRANT SELECT, INSERT, UPDATE ON TABLES TO enersi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA legacy GRANT SELECT, INSERT, UPDATE ON TABLES TO enersi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA audit GRANT SELECT ON TABLES TO enersi_app;
  END IF;
END $$;
