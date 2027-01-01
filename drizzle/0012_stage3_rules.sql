-- Stage 3 (cash): rules the database keeps, whatever the app does.
SELECT set_config('app.source', 'migration', true);
--> statement-breakpoint
-- The standard triggers (no delete, updated_at, change history) on the new tables.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cash_entries', 'cash_day_closes', 'official_entries', 'official_links', 'project_loans', 'project_loan_repayments', 'bank_imports', 'bank_lines'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.forbid_delete()', t || '_no_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON core.%I FOR EACH STATEMENT EXECUTE FUNCTION core.forbid_delete()', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at()', t || '_touch', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON core.%I FOR EACH ROW EXECUTE FUNCTION audit.log_change()', t || '_audit', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- Cash entries:
-- 1. the company must be one of the account's companies;
-- 2. once approved, the money fields never change, and a cancelled entry stays cancelled;
-- 3. nothing that moves money may land in, or change, a closed day.
-- Official status, document due date and notes stay editable: they don't move money.
CREATE OR REPLACE FUNCTION core.cash_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  money_changed boolean := TG_OP = 'INSERT' OR
    (NEW.company_id, NEW.cash_account_id, NEW.entry_date, NEW.kind, NEW.amount, NEW.partner_id, NEW.entry_type_id,
     NEW.project_id, NEW.cost_centre_id, NEW.counter_account_id, NEW.transfer_id, NEW.reversal_of_id)
    IS DISTINCT FROM
    (OLD.company_id, OLD.cash_account_id, OLD.entry_date, OLD.kind, OLD.amount, OLD.partner_id, OLD.entry_type_id,
     OLD.project_id, OLD.cost_centre_id, OLD.counter_account_id, OLD.transfer_id, OLD.reversal_of_id);
  status_changed boolean := TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status;
  locked date;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.company_id IS DISTINCT FROM OLD.company_id OR NEW.cash_account_id IS DISTINCT FROM OLD.cash_account_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM core.cash_accounts a
      WHERE a.id = NEW.cash_account_id AND a.archived_at IS NULL
        AND (a.company_id = NEW.company_id OR EXISTS (
          SELECT 1 FROM core.cash_account_companies l
          WHERE l.cash_account_id = a.id AND l.company_id = NEW.company_id AND l.archived_at IS NULL))
    ) THEN
      RAISE EXCEPTION 'the company is not one of the account''s companies' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status <> 'draft' THEN
    IF money_changed THEN
      RAISE EXCEPTION 'an approved cash entry is fixed; cancel it instead' USING ERRCODE = 'P0001';
    END IF;
    IF status_changed AND NOT (OLD.status = 'approved' AND NEW.status = 'cancelled') THEN
      RAISE EXCEPTION 'an approved cash entry is fixed; cancel it instead' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF money_changed OR status_changed THEN
    SELECT max(c.day) INTO locked FROM core.cash_day_closes c
    WHERE c.reopened_at IS NULL
      AND c.cash_account_id IN (NEW.cash_account_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.cash_account_id END);
    IF locked IS NOT NULL AND (NEW.entry_date <= locked OR (TG_OP = 'UPDATE' AND OLD.entry_date <= locked)) THEN
      RAISE EXCEPTION 'the day is closed for this account (closed up to %)', locked USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER cash_entries_guard BEFORE INSERT OR UPDATE ON core.cash_entries
  FOR EACH ROW EXECUTE FUNCTION core.cash_entry_guard();
--> statement-breakpoint
-- A day close is fixed; only its reopening is added, once.
CREATE OR REPLACE FUNCTION core.cash_day_close_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.cash_account_id, NEW.day, NEW.expected, NEW.counted, NEW.note, NEW.closed_by)
     IS DISTINCT FROM (OLD.cash_account_id, OLD.day, OLD.expected, OLD.counted, OLD.note, OLD.closed_by)
     OR OLD.reopened_at IS NOT NULL THEN
    RAISE EXCEPTION 'a day close is fixed; reopen it instead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER cash_day_closes_guard BEFORE UPDATE ON core.cash_day_closes
  FOR EACH ROW EXECUTE FUNCTION core.cash_day_close_guard();
--> statement-breakpoint
-- A posted official entry keeps its amount, date, company, kind and accounts; it is cancelled with a reason.
-- The one change of kind: the accountant marks an entry still waiting for its management record as official only.
CREATE OR REPLACE FUNCTION core.official_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'cancelled'
     OR (NEW.kind IS DISTINCT FROM OLD.kind AND NOT (OLD.kind = 'unmatched' AND NEW.kind = 'official_only'))
     OR (NEW.company_id, NEW.entry_date, NEW.amount, NEW.debit_account, NEW.credit_account)
        IS DISTINCT FROM (OLD.company_id, OLD.entry_date, OLD.amount, OLD.debit_account, OLD.credit_account) THEN
    RAISE EXCEPTION 'a posted official entry is fixed; cancel it instead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER official_entries_guard BEFORE UPDATE ON core.official_entries
  FOR EACH ROW EXECUTE FUNCTION core.official_entry_guard();
--> statement-breakpoint
-- A link's amount is fixed; a wrong link is archived and a new one added.
CREATE OR REPLACE FUNCTION core.official_link_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.official_entry_id, NEW.cash_entry_id, NEW.amount) IS DISTINCT FROM (OLD.official_entry_id, OLD.cash_entry_id, OLD.amount) THEN
    RAISE EXCEPTION 'an official link is fixed; archive it instead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER official_links_guard BEFORE UPDATE ON core.official_links
  FOR EACH ROW EXECUTE FUNCTION core.official_link_guard();
--> statement-breakpoint
-- A loan's sides, amount and dates are fixed once approved; it is cancelled with a reason, never changed.
-- A repayment is fixed; it is cancelled with a reason.
CREATE OR REPLACE FUNCTION core.project_loan_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (
     (NEW.kind, NEW.loan_date, NEW.lender_company_id, NEW.lender_project_id, NEW.lender_cost_centre_id,
      NEW.borrower_company_id, NEW.borrower_project_id, NEW.borrower_cost_centre_id, NEW.amount, NEW.due_date)
     IS DISTINCT FROM
     (OLD.kind, OLD.loan_date, OLD.lender_company_id, OLD.lender_project_id, OLD.lender_cost_centre_id,
      OLD.borrower_company_id, OLD.borrower_project_id, OLD.borrower_cost_centre_id, OLD.amount, OLD.due_date)
     OR OLD.status = 'cancelled'
     OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'cancelled')) THEN
    RAISE EXCEPTION 'an approved loan is fixed; cancel it instead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER project_loans_guard BEFORE UPDATE ON core.project_loans
  FOR EACH ROW EXECUTE FUNCTION core.project_loan_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core.project_loan_repayment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'cancelled' OR (NEW.loan_id, NEW.repaid_on, NEW.amount) IS DISTINCT FROM (OLD.loan_id, OLD.repaid_on, OLD.amount) THEN
    RAISE EXCEPTION 'a loan repayment is fixed; cancel it instead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER project_loan_repayments_guard BEFORE UPDATE ON core.project_loan_repayments
  FOR EACH ROW EXECUTE FUNCTION core.project_loan_repayment_guard();
--> statement-breakpoint
-- A statement file and its lines are facts from the bank: their figures never change.
-- A line's match may change (unmatched, matched, ignored); an import record never changes.
CREATE OR REPLACE FUNCTION core.bank_import_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.cash_account_id, NEW.file_hash, NEW.format, NEW.period_from, NEW.period_to, NEW.opening_balance, NEW.closing_balance, NEW.line_count, NEW.new_lines)
     IS DISTINCT FROM (OLD.cash_account_id, OLD.file_hash, OLD.format, OLD.period_from, OLD.period_to, OLD.opening_balance, OLD.closing_balance, OLD.line_count, OLD.new_lines) THEN
    RAISE EXCEPTION 'a bank statement is fixed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bank_imports_guard BEFORE UPDATE ON core.bank_imports
  FOR EACH ROW EXECUTE FUNCTION core.bank_import_guard();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core.bank_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.import_id, NEW.cash_account_id, NEW.line_date, NEW.direction, NEW.amount, NEW.doc_number, NEW.counterparty_name,
      NEW.counterparty_tax_id, NEW.counterparty_account, NEW.purpose, NEW.line_hash)
     IS DISTINCT FROM (OLD.import_id, OLD.cash_account_id, OLD.line_date, OLD.direction, OLD.amount, OLD.doc_number, OLD.counterparty_name,
      OLD.counterparty_tax_id, OLD.counterparty_account, OLD.purpose, OLD.line_hash) THEN
    RAISE EXCEPTION 'a bank statement line is fixed' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER bank_lines_guard BEFORE UPDATE ON core.bank_lines
  FOR EACH ROW EXECUTE FUNCTION core.bank_line_guard();
--> statement-breakpoint
-- Rights for the two new areas, from the plan's permissions table. All editable on the roles page.
-- official: create = post entries, approve = official-only entries and cancelling.
-- reconciliation: create = move a record's documents status, approve = Not for official books and settling a gap.
INSERT INTO core.permissions (role_id, area, can_view, can_create, can_approve, can_change_approved)
SELECT r.id, p.area, p.v, p.c, p.a, p.ca
FROM core.roles r
JOIN (VALUES
  ('owner', 'official', true, false, false, false),
  ('owner', 'reconciliation', true, true, false, false),
  ('accountant', 'official', true, true, true, true),
  ('accountant', 'reconciliation', true, true, true, true),
  ('director', 'official', true, false, false, false),
  ('director', 'reconciliation', true, false, false, false),
  ('cashier', 'reconciliation', true, true, false, false),
  ('project_manager', 'reconciliation', true, false, false, false)
) AS p(role, area, v, c, a, ca) ON p.role = r.code
WHERE NOT EXISTS (SELECT 1 FROM core.permissions x WHERE x.role_id = r.id AND x.area = p.area);
