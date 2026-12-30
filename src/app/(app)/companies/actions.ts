"use server";

import { getDb } from "@/db/client";
import * as svc from "@/domain/companies";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

export async function createCompanyAction(f: FormData) {
  const c = await requireAction("companies", "create");
  await attempt("/companies", async () => {
    const id = await svc.createCompany(getDb(), c.user.id, { name: str(f, "name"), code: str(f, "code"), kind: str(f, "kind") === "owner" ? "owner" : "company" });
    return `/companies/${id}`;
  });
}

export async function renameCompanyAction(f: FormData) {
  const c = await requireAction("companies", "create");
  const id = str(f, "id");
  await attempt(`/companies/${id}`, () => svc.renameCompany(getDb(), c.user.id, id, str(f, "name"), str(f, "shortName")));
}

export async function setDetailsAction(f: FormData) {
  const c = await requireAction("companies", "create");
  const id = str(f, "id");
  await attempt(`/companies/${id}`, () => svc.setCompanyDetails(getDb(), c.user.id, id, { legalForm: opt(f, "legalForm"), taxId: opt(f, "taxId"), address: opt(f, "address"), validFrom: str(f, "validFrom") }));
}

export async function addBankAction(f: FormData) {
  const c = await requireAction("companies", "create");
  const id = str(f, "id");
  await attempt(`/companies/${id}`, () => svc.addBankAccount(getDb(), c.user.id, id, { bankName: str(f, "bankName"), bankCode: opt(f, "bankCode"), accountNumber: str(f, "accountNumber"), validFrom: str(f, "validFrom") }));
}

export async function closeBankAction(f: FormData) {
  const c = await requireAction("companies", "create");
  const id = str(f, "companyId");
  await attempt(`/companies/${id}`, () => svc.closeBankAccount(getDb(), c.user.id, str(f, "bankId"), str(f, "validTo")));
}

export async function createInvestorAction(f: FormData) {
  const c = await requireAction("companies", "create");
  await attempt("/companies#investors", async () => {
    await svc.createInvestor(getDb(), c.user.id, { fullName: str(f, "fullName"), phone: opt(f, "phone"), note: opt(f, "note") });
  });
}

export async function setShareAction(f: FormData) {
  const c = await requireAction("companies", "create");
  await attempt("/companies#investors", () => svc.setInvestorShare(getDb(), c.user.id, { investorId: str(f, "investorId"), companyId: str(f, "companyId"), percent: str(f, "percent"), validFrom: str(f, "validFrom") }));
}
