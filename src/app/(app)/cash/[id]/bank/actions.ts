"use server";

// Loading a statement and recording its lines need cash/create in the account's company;
// ignoring a line (it then leaves the reconciliation view) needs cash/approve.

import { getDb } from "@/db/client";
import * as svc from "@/domain/bank/statements";
import { getAccount } from "@/domain/cash";
import { UserError } from "@/domain/errors";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

/** Back to the view of lines the person was on (filters, search, sort), if it is this account's page. */
const back = (f: FormData) => {
  const page = `/cash/${str(f, "accountId")}/bank`;
  const view = opt(f, "view");
  return view && (view === page || view.startsWith(`${page}?`)) ? view : page;
};

async function company(accountId: string) {
  const a = await getAccount(getDb(), accountId);
  if (!a?.companyIds[0]) throw new UserError("error.not_found");
  return a.companyIds[0];
}

export async function uploadStatementAction(f: FormData) {
  await attempt(back(f), async () => {
    const accountId = str(f, "accountId");
    const c = await requireAction("cash", "create", await company(accountId));
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("bank.bad_file");
    const r = await svc.importStatement(getDb(), c.user.id, accountId, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
    return `/cash/${accountId}/bank?${new URLSearchParams({ lines: String(r.lines), fresh: String(r.fresh), matched: String(r.matched), drafts: String(r.drafts), unmatched: String(r.unmatched) })}`;
  });
}

export async function linkLineAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("cash", "create", await company(str(f, "accountId")));
    await svc.linkLine(getDb(), c.user.id, str(f, "lineId"), str(f, "entryId"));
  });
}

export async function entryForLineAction(f: FormData) {
  await attempt(back(f), async () => {
    const companyId = await company(str(f, "accountId"));
    const c = await requireAction("cash", "create", companyId);
    await svc.entryForLine(getDb(), c.user.id, str(f, "lineId"), {
      companyId, kind: str(f, "kind"), partnerId: opt(f, "partnerId"), entryTypeId: opt(f, "entryTypeId"), projectId: opt(f, "projectId"),
      costCentreId: opt(f, "costCentreId"), payee: opt(f, "payee"), comment: opt(f, "comment"),
    });
  });
}

export async function unlinkLineAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("cash", "create", await company(str(f, "accountId")));
    await svc.unlinkLine(getDb(), c.user.id, str(f, "lineId"));
  });
}

export async function ignoreLineAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("cash", "approve", await company(str(f, "accountId")));
    await svc.ignoreLine(getDb(), c.user.id, str(f, "lineId"), str(f, "reason"));
  });
}

export async function unignoreLineAction(f: FormData) {
  await attempt(back(f), async () => {
    const c = await requireAction("cash", "approve", await company(str(f, "accountId")));
    await svc.unignoreLine(getDb(), c.user.id, str(f, "lineId"));
  });
}
