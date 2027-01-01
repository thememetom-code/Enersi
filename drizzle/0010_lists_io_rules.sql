-- Standard rules: never deleted, updated_at kept, every change in the history.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['data_exports', 'import_batches'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.forbid_delete()', t || '_no_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON core.%I FOR EACH STATEMENT EXECUTE FUNCTION core.forbid_delete()', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at()', t || '_touch', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION audit.log_change()', t || '_audit', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- An export record never changes.
CREATE OR REPLACE FUNCTION core.data_export_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'an export record is fixed' USING ERRCODE = 'P0001';
END $$;
--> statement-breakpoint
CREATE TRIGGER data_exports_guard BEFORE UPDATE ON core.data_exports
  FOR EACH ROW EXECUTE FUNCTION core.data_export_guard();
--> statement-breakpoint
-- A batch is checked once: applied or discarded is final, and its rows never change.
CREATE OR REPLACE FUNCTION core.import_batch_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'preview' OR NEW.rows IS DISTINCT FROM OLD.rows OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'an import batch is fixed once checked' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER import_batches_guard BEFORE UPDATE ON core.import_batches
  FOR EACH ROW EXECUTE FUNCTION core.import_batch_guard();
