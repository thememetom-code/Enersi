-- Stage 1 (rules and lists) from the rebuild plan of 31 Dec 2026. Everything here can be changed in the app.
SELECT set_config('app.source', 'migration', true);
--> statement-breakpoint
-- The standard triggers (no delete, updated_at, change history) on the new tables.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cost_centres', 'cash_entry_types', 'cash_account_companies'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.forbid_delete()', t || '_no_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON core.%I FOR EACH STATEMENT EXECUTE FUNCTION core.forbid_delete()', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at()', t || '_touch', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION audit.log_change()', t || '_audit', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Roles the plan adds: brigade leader (own brigade, no money amounts), director (signs Didox documents), staff (own pay).
INSERT INTO core.roles (code, name) VALUES
  ('brigade_leader', 'Бригадир'),
  ('director', 'Директор'),
  ('staff', 'Ходим')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
INSERT INTO core.permissions (role_id, area, can_view, can_create, can_approve, can_change_approved)
SELECT r.id, p.area, p.v, p.c, false, false
FROM core.roles r
JOIN (VALUES
  ('brigade_leader', 'payroll', true, true),
  ('brigade_leader', 'projects', true, false),
  ('director', 'companies', true, false),
  ('director', 'partners', true, false),
  ('director', 'catalog', true, false),
  ('director', 'reports', true, false),
  ('director', 'cash', true, false),
  ('director', 'purchasing', true, false),
  ('director', 'warehouse', true, false),
  ('director', 'projects', true, false),
  ('director', 'production', true, false),
  ('director', 'payroll', true, false)
) AS p(role, area, v, c) ON p.role = r.code
WHERE NOT EXISTS (SELECT 1 FROM core.permissions x WHERE x.role_id = r.id AND x.area = p.area);
--> statement-breakpoint
-- Starter cost centres. The Ko'k Terak workshop is Metal Flow's.
INSERT INTO core.cost_centres (company_id, code, name, kind)
SELECT c.id, v.code, v.name, v.kind
FROM core.companies c
JOIN (VALUES
  ('metal-flow', 'workshop', 'Цех (Кўк Терак)', 'workshop'),
  ('metal-flow', 'office', 'Офис', 'office'),
  ('metal-flow', 'transport', 'Транспорт', 'transport'),
  ('metal-flow', 'management', 'Бошқарув', 'management'),
  ('enersi', 'office', 'Офис', 'office'),
  ('enersi', 'transport', 'Транспорт', 'transport'),
  ('enersi', 'management', 'Бошқарув', 'management')
) AS v(company, code, name, kind) ON v.company = c.code
WHERE c.archived_at IS NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Starter expense and other-income types from the plan's cash section.
INSERT INTO core.cash_entry_types (code, name, direction, places, needs_comment) VALUES
  ('fuel', 'Ёқилғи', 'expense', ARRAY['project','workshop'], false),
  ('transport', 'Транспорт ва юк ташиш', 'expense', ARRAY['project','workshop'], false),
  ('meals', 'Тушлик', 'expense', ARRAY['project'], false),
  ('small_purchases', 'Майда харид', 'expense', ARRAY['project','workshop','overhead'], false),
  ('business_trips', 'Хизмат сафари', 'expense', ARRAY['project','overhead'], false),
  ('repairs', 'Асбоб-ускуна таъмири', 'expense', ARRAY['workshop','overhead'], false),
  ('rent', 'Ижара', 'expense', ARRAY['overhead'], false),
  ('utilities', 'Коммунал хизматлар', 'expense', ARRAY['workshop','overhead'], false),
  ('telecom', 'Алоқа ва интернет', 'expense', ARRAY['overhead'], false),
  ('office', 'Офис ва хўжалик', 'expense', ARRAY['overhead'], false),
  ('bank_fees', 'Банк хизмати', 'expense', ARRAY['overhead'], false),
  ('taxes', 'Солиқ ва йиғимлар', 'expense', ARRAY['overhead'], false),
  ('other_expense', 'Бошқа харажат', 'expense', ARRAY['project','workshop','overhead'], true),
  ('scrap_sales', 'Металлом сотуви', 'income', ARRAY['project','workshop','overhead'], false),
  ('rental_income', 'Ижарадан даромад', 'income', ARRAY['overhead'], false),
  ('bank_interest', 'Банк фоизи', 'income', ARRAY['overhead'], false),
  ('other_income', 'Бошқа даромад', 'income', ARRAY['project','workshop','overhead'], true)
ON CONFLICT (code) DO NOTHING;
