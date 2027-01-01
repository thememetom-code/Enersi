"use server";

// Opening balances count straight away, so they need cash/approve in the company.

import { getDb } from "@/db/client";
import * as svc from "@/domain/balances";
import { requireAction } from "@/server/auth";
import { attempt, str } from "@/server/forms";

const BACK = "/cash/openings";

export async function setAccountOpeningAction(f: FormData) {
  await attempt(BACK, async () => {
    const c = await requireAction("cash", "approve", str(f, "companyId"));
    await svc.setAccountOpening(getDb(), c.user.id, { accountId: str(f, "accountId"), companyId: str(f, "companyId"), date: str(f, "date"), amount: str(f, "amount") });
  });
}

export async function setHolderOpeningAction(f: FormData) {
  await attempt(BACK, async () => {
    const h = await svc.parseHolder(getDb(), str(f, "holder"));
    const c = await requireAction("cash", "approve", h.companyId);
    await svc.setHolderOpening(getDb(), c.user.id, { holder: str(f, "holder"), date: str(f, "date"), amount: str(f, "amount") });
  });
}
