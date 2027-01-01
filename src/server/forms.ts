import "server-only";
import { redirect } from "next/navigation";
import { UserError, dbRuleMessage } from "@/domain/errors";
import { sendAlert } from "@/lib/alert";

const DB_RULES: [RegExp, string][] = [
  [/add up to/, "error.shares_over_100"],
  [/base unit/, "catalog.base_unit_fixed"],
  [/import batch is fixed|export record is fixed/, "io.fixed"],
  [/fixed once set/, "error.factor"],
  [/day is closed/, "cash.day_closed"],
  [/approved cash entry is fixed/, "cash.entry_fixed"],
  [/account's companies/, "cash.wrong_company"],
  [/official entry is fixed/, "rec.official_fixed"],
  [/approved loan is fixed|loan repayment is fixed/, "loan.fixed"],
  [/bank statement( line)? is fixed/, "bank.fixed"],
];

/**
 * Run a form's work, then go back to `back`: with ?ok=1, or with ?e=<message key> and its values.
 * Mistakes people can fix are shown on the page; anything unexpected also alerts the owner.
 */
export async function attempt(back: string, fn: () => Promise<string | void>): Promise<never> {
  let target: string;
  try {
    const next = await fn();
    target = withParams(next ?? back, { ok: "1" });
  } catch (e) {
    target = withParams(back, errorParams(e));
  }
  redirect(target);
}

function withParams(path: string, params: Record<string, string>) {
  const [p, q] = path.split("?");
  const sp = new URLSearchParams(q);
  sp.delete("ok"); sp.delete("e");
  for (const [k, v] of Object.entries(params)) sp.set(k, v);
  return `${p}?${sp}`;
}

function errorParams(e: unknown): Record<string, string> {
  if (e instanceof UserError) return { e: e.key, ...Object.fromEntries(Object.entries(e.params).map(([k, v]) => [k, String(v)])) };
  const rule = dbRuleMessage(e);
  if (rule) {
    if (rule === "duplicate") return { e: "error.duplicate" };
    if (rule === "overlap") return { e: "error.overlap" };
    if (rule === "check") return { e: "error.invalid" };
    for (const [re, key] of DB_RULES) if (re.test(rule)) return { e: key };
    return { e: "error.invalid" };
  }
  if (e instanceof Error && e.message === "forbidden") return { e: "error.forbidden" };
  console.error(e);
  void sendAlert("иловада хато", e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e));
  return { e: "error.unknown" };
}

/** Message for ?e=… on a page, in the person's script. */
export function flashFrom(t: (k: never, p?: Record<string, string>) => string, sp: Record<string, string | undefined>) {
  const { e, ok, ...rest } = sp;
  return {
    error: e && /^[a-z_.]+$/.test(e) ? t(e as never, rest as Record<string, string>) : null,
    ok: ok ? t("common.saved" as never) : null,
  };
}

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const opt = (f: FormData, k: string) => str(f, k) || undefined;
