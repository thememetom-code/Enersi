-- The old app's third organisation, "nfs", is a separate company (owner's answer, 29 Dec 2026).
-- Its name is taken from the old app's copy if one has been loaded; the owner can rename it in the app.
-- Everyone who is owner in another company becomes owner here too, so the owner sees it at once.
SELECT set_config('app.source', 'migration', true);
--> statement-breakpoint
DO $$
DECLARE
  tbl text;
  old_name text;
BEGIN
  IF EXISTS (SELECT 1 FROM core.companies WHERE legacy_id = 'nfs' OR code = 'nfs') THEN
    RETURN;
  END IF;
  SELECT table_name INTO tbl FROM legacy.registry WHERE type = 'organizations';
  IF tbl IS NOT NULL THEN
    EXECUTE format('SELECT nullif(trim(data->>''name''), '''') FROM legacy.%I WHERE old_id = ''nfs''', tbl) INTO old_name;
  END IF;
  INSERT INTO core.companies (group_id, legacy_id, code, name, kind)
  VALUES ((SELECT id FROM core.groups ORDER BY created_at LIMIT 1), 'nfs', 'nfs', coalesce(old_name, 'NFS'), 'company');

  INSERT INTO core.user_company_roles (user_id, company_id, role_id)
  SELECT DISTINCT ucr.user_id, (SELECT id FROM core.companies WHERE code = 'nfs'), ucr.role_id
  FROM core.user_company_roles ucr JOIN core.roles r ON r.id = ucr.role_id
  WHERE r.code = 'owner' AND ucr.archived_at IS NULL;
END $$;
