"use server";

// Entering a loan needs cash/create in the lender's company. Approving, cancelling and repaying need
// cash/approve in both companies: a loan between companies is a debt between them too.

import { getDb } from "@/db/client";
import * as svc from "@/domain/balances";
import { UserError } from "@/domain/errors";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

const BACK = "/cash/loans";

async function loan(id: string) {
  const l = await svc.getLoan(getDb(), id);
  if (!l) throw new UserError("error.not_found");
  return l;
}

async function approverOf(l: { lenderCompanyId: string; borrowerCompanyId: string }) {
  const c = await requireAction("cash", "approve", l.lenderCompanyId);
  await requireAction("cash", "approve", l.borrowerCompanyId);
  return c;
}

export async function createLoanAction(f: FormData) {
  await attempt(BACK, async () => {
    const lender = await svc.parseHolder(getDb(), str(f, "lender"));
    const borrower = await svc.parseHolder(getDb(), str(f, "borrower"));
    const c = await requireAction("cash", "create", lender.companyId);
    await requireAction("cash", "view", borrower.companyId);
    await svc.createLoan(getDb(), c.user.id, {
      lender: str(f, "lender"), borrower: str(f, "borrower"), date: str(f, "date"), amount: str(f, "amount"), dueDate: str(f, "dueDate"), reason: opt(f, "reason"),
    });
  });
}

export async function approveLoanAction(f: FormData) {
  await attempt(BACK, async () => {
    const l = await loan(str(f, "id"));
    const c = await approverOf(l);
    await svc.approveLoan(getDb(), c.user.id, l.id);
  });
}

export async function cancelLoanAction(f: FormData) {
  await attempt(BACK, async () => {
    const l = await loan(str(f, "id"));
    const c = l.status === "draft" ? await requireAction("cash", "create", l.lenderCompanyId) : await approverOf(l);
    await svc.cancelLoan(getDb(), c.user.id, l.id, str(f, "reason"));
  });
}

export async function repayLoanAction(f: FormData) {
  await attempt(BACK, async () => {
    const l = await loan(str(f, "id"));
    const c = await approverOf(l);
    await svc.repayLoan(getDb(), c.user.id, l.id, { amount: str(f, "amount"), date: str(f, "date") });
  });
}

export async function cancelRepaymentAction(f: FormData) {
  await attempt(BACK, async () => {
    const l = await loan(str(f, "loanId"));
    const c = await approverOf(l);
    await svc.cancelRepayment(getDb(), c.user.id, str(f, "id"), str(f, "reason"));
  });
}
