"use server";

// Rights count in the company the money moves in the name of: entering needs cash/create there,
// approving, cancelling an approved entry and reopening a day need cash/approve.

import { getDb } from "@/db/client";
import * as svc from "@/domain/cash";
import { UserError } from "@/domain/errors";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

/** Back to the ledger view the person was on (dates, filters, sort), if it is this account's page. */
const back = (f: FormData) => {
  const page = `/cash/${str(f, "accountId")}`;
  const view = opt(f, "view");
  return view && (view === page || view.startsWith(`${page}?`)) ? view : page;
};

async function entry(id: string) {
  const e = await svc.getEntry(getDb(), id);
  if (!e) throw new UserError("error.not_found");
  return e;
}

export async function createEntryAction(f: FormData) {
  const companyId = str(f, "companyId");
  const c = await requireAction("cash", "create", companyId);
  await attempt(back(f), () => svc.createEntry(getDb(), c.user.id, {
    accountId: str(f, "accountId"), companyId, date: str(f, "date"), kind: str(f, "kind"), amount: str(f, "amount"),
    partnerId: opt(f, "partnerId"), entryTypeId: opt(f, "entryTypeId"), projectId: opt(f, "projectId"), costCentreId: opt(f, "costCentreId"),
    payee: opt(f, "payee"), comment: opt(f, "comment"),
  }).then(() => undefined));
}

export async function createTransferAction(f: FormData) {
  const fromCompanyId = str(f, "fromCompanyId");
  const toCompanyId = str(f, "toCompanyId");
  const c = await requireAction("cash", "create", fromCompanyId);
  await requireAction("cash", "create", toCompanyId);
  await attempt(back(f), () => svc.createTransfer(getDb(), c.user.id, {
    fromAccountId: str(f, "accountId"), fromCompanyId, toAccountId: str(f, "toAccountId"), toCompanyId, date: str(f, "date"), amount: str(f, "amount"), comment: opt(f, "comment"),
  }).then(() => undefined));
}

export async function approveEntryAction(f: FormData) {
  await attempt(back(f), async () => {
    const e = await entry(str(f, "id"));
    const c = await requireAction("cash", "approve", e.companyId);
    await svc.approveEntry(getDb(), c.user.id, e.id);
  });
}

export async function cancelEntryAction(f: FormData) {
  await attempt(back(f), async () => {
    const e = await entry(str(f, "id"));
    const c = await requireAction("cash", e.status === "draft" ? "create" : "approve", e.companyId);
    await svc.cancelEntry(getDb(), c.user.id, e.id, str(f, "reason"));
  });
}

async function accountCompanies(accountId: string) {
  const a = await svc.getAccount(getDb(), accountId);
  if (!a) throw new UserError("error.not_found");
  return a.companyIds;
}

/** The cashier of any of the account's companies may close its day. */
export async function closeDayAction(f: FormData) {
  await attempt(back(f), async () => {
    const ids = await accountCompanies(str(f, "accountId"));
    let c;
    for (const id of ids) {
      try { c = await requireAction("cash", "create", id); break; } catch { /* try the next company */ }
    }
    if (!c) throw new Error("forbidden");
    await svc.closeDay(getDb(), c.user.id, { accountId: str(f, "accountId"), day: str(f, "day"), counted: str(f, "counted"), note: opt(f, "note") });
  });
}

export async function reopenDayAction(f: FormData) {
  await attempt(back(f), async () => {
    const ids = await accountCompanies(str(f, "accountId"));
    let c;
    for (const id of ids) {
      try { c = await requireAction("cash", "approve", id); break; } catch { /* try the next company */ }
    }
    if (!c) throw new Error("forbidden");
    await svc.reopenDay(getDb(), c.user.id, str(f, "id"), str(f, "reason"));
  });
}
