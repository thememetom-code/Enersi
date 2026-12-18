-- Safe number reading for checks over the old app's data: "1 204 500,50" → 1204500.50, junk → null.
CREATE OR REPLACE FUNCTION legacy.to_num(v text) RETURNS numeric LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text := replace(replace(replace(coalesce(v, ''), ' ', ''), chr(160), ''), ',', '.');
BEGIN
  IF s ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    RETURN s::numeric;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enersi_app') THEN
    GRANT EXECUTE ON FUNCTION legacy.to_num(text) TO enersi_app;
  END IF;
END $$;
