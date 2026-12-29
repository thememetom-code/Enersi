-- Owner's answer, 29 Dec 2026: the old app's "nfs" organisation (named "Enersi") is ENERSI (NRC),
-- the company with code "enersi", not a separate company. Its records move there and the extra
-- company added by 0004 is archived (nothing is deleted). Also: units the old app uses.
SELECT set_config('app.source', 'migration', true);
--> statement-breakpoint
DO $$
DECLARE
  extra uuid := (SELECT id FROM core.companies WHERE code = 'nfs');
  target uuid := (SELECT id FROM core.companies WHERE code = 'enersi');
BEGIN
  IF extra IS NULL OR target IS NULL THEN
    RETURN;
  END IF;
  UPDATE core.cash_accounts SET company_id = target WHERE company_id = extra;
  UPDATE core.projects SET company_id = target WHERE company_id = extra;
  UPDATE core.warehouses SET company_id = target WHERE company_id = extra;
  UPDATE core.company_details SET archived_at = now() WHERE company_id = extra AND archived_at IS NULL;
  UPDATE core.company_bank_accounts SET archived_at = now() WHERE company_id = extra AND archived_at IS NULL;
  UPDATE core.investor_shares SET archived_at = now() WHERE company_id = extra AND archived_at IS NULL;
  UPDATE core.approval_rules SET archived_at = now() WHERE company_id = extra AND archived_at IS NULL;
  UPDATE core.user_company_roles SET archived_at = now() WHERE company_id = extra AND archived_at IS NULL;
  UPDATE core.companies SET legacy_id = NULL, archived_at = now() WHERE id = extra;
END $$;
--> statement-breakpoint
INSERT INTO core.units (code, name, dimension) VALUES
  ('service', 'хизмат', 'count'),
  ('day', 'кун', 'time')
ON CONFLICT (code) DO NOTHING;
