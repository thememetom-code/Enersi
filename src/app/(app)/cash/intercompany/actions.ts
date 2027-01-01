"use server";

// A settlement is an ordinary transfer between the two companies (a draft, approved like any cash entry),
// so entering one needs cash/create in both companies.

import { getDb } from "@/db/client";
import { createTransfer } from "@/domain/cash";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

const back = (f: FormData) => `/cash/intercompany?month=${encodeURIComponent(str(f, "month"))}`;

/** The company that owes pays the one it owes, from one of its accounts into one of theirs. */
export async function settlePaymentAction(f: FormData) {
  const debtorId = str(f, "debtorId");
  const creditorId = str(f, "creditorId");
  const c = await requireAction("cash", "create", debtorId);
  await requireAction("cash", "create", creditorId);
  await attempt(back(f), () => createTransfer(getDb(), c.user.id, {
    fromAccountId: str(f, "fromAccountId"), fromCompanyId: debtorId, toAccountId: str(f, "toAccountId"), toCompanyId: creditorId,
    date: str(f, "date"), amount: str(f, "amount"), comment: opt(f, "comment"),
  }).then(() => undefined));
}

/**
 * In a shared kassa, the share the debtor spent moves to it from the creditor: its share is back at zero and
 * the debt stays, now as a transfer. No money moves.
 */
export async function moveShareAction(f: FormData) {
  const debtorId = str(f, "debtorId");
  const creditorId = str(f, "creditorId");
  const c = await requireAction("cash", "create", debtorId);
  await requireAction("cash", "create", creditorId);
  await attempt(back(f), () => createTransfer(getDb(), c.user.id, {
    fromAccountId: str(f, "accountId"), fromCompanyId: creditorId, toAccountId: str(f, "accountId"), toCompanyId: debtorId,
    date: str(f, "date"), amount: str(f, "amount"), comment: opt(f, "comment"),
  }).then(() => undefined));
}
