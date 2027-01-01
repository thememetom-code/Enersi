"use server";

// reconciliation/create: move a record between Documents pending and No documents.
// reconciliation/approve: Not for official books (the accountant), and moving a record back from it.
// official/create: post records to the official books, link a missing management record.
// official/approve: official-only and unmatched entries, marking official only, cancelling.
// Each right counts in the record's own company.

import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { officialEntries } from "@/db/schema";
import { can } from "@/domain/access/access";
import { getEntry } from "@/domain/cash";
import { UserError } from "@/domain/errors";
import * as svc from "@/domain/reconciliation";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

/** Back to the gap list view the person was on (filters, search, sort). */
const back = (f: FormData) => {
  const view = opt(f, "view");
  return view && (view === "/reconciliation" || view.startsWith("/reconciliation?")) ? view : "/reconciliation";
};

async function entryCompany(id: string) {
  const e = await getEntry(getDb(), id);
  if (!e) throw new UserError("error.not_found");
  return e.companyId;
}

async function officialCompany(id: string) {
  const [o] = await getDb().select({ companyId: officialEntries.companyId }).from(officialEntries).where(eq(officialEntries.id, id));
  if (!o) throw new UserError("error.not_found");
  return o.companyId;
}

export async function setDocumentsAction(f: FormData) {
  await attempt(back(f), async () => {
    const companyId = await entryCompany(str(f, "id"));
    const c = await requireAction("reconciliation", "create", companyId);
    await svc.setDocumentsStatus(getDb(), c.user.id, str(f, "id"), { status: str(f, "status"), dueDate: opt(f, "dueDate"), responsibleId: opt(f, "responsibleId") },
      can(c.access, "reconciliation", "approve", companyId));
  });
}

export async function markNotOfficialAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("reconciliation", "approve", await entryCompany(str(f, "id")));
    await svc.markNotOfficial(getDb(), c.user.id, str(f, "id"), str(f, "reason"));
  });
}

export async function postAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("official", "create", await entryCompany(str(f, "id")));
    await svc.postToOfficial(getDb(), c.user.id, {
      links: [{ cashEntryId: str(f, "id"), amount: str(f, "amount") }], date: str(f, "date"),
      debitAccount: opt(f, "debit"), creditAccount: opt(f, "credit"), documentRef: opt(f, "documentRef"), description: opt(f, "description"),
    });
  });
}

export async function addOfficialAction(f: FormData) {
  const companyId = str(f, "companyId");
  const c = await requireAction("official", "approve", companyId);
  const kind = str(f, "kind") === "unmatched" ? "unmatched" : "official_only";
  await attempt(back(f), () => svc.addOfficialEntry(getDb(), c.user.id, kind, {
    companyId, date: str(f, "date"), amount: str(f, "amount"), debitAccount: opt(f, "debit"), creditAccount: opt(f, "credit"),
    documentRef: opt(f, "documentRef"), description: opt(f, "description"), reason: opt(f, "reason"),
  }).then(() => undefined));
}

export async function linkUnmatchedAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("official", "create", await officialCompany(str(f, "id")));
    await svc.linkUnmatched(getDb(), c.user.id, str(f, "id"), str(f, "cashEntryId"));
  });
}

export async function markOfficialOnlyAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("official", "approve", await officialCompany(str(f, "id")));
    await svc.markOfficialOnly(getDb(), c.user.id, str(f, "id"), str(f, "reason"));
  });
}

export async function cancelOfficialAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("official", "approve", await officialCompany(str(f, "id")));
    await svc.cancelOfficial(getDb(), c.user.id, str(f, "id"), str(f, "reason"));
  });
}
