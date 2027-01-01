"use server";

// The owner and the accountant (cash approvers) keep these lists; cashiers only see them.

import { getDb } from "@/db/client";
import * as svc from "@/domain/lists";
import { requireAction } from "@/server/auth";
import { attempt, str } from "@/server/forms";

const entry = (f: FormData): svc.EntryTypeInput => ({
  code: (f.get("code") as string | null) ?? undefined, name: str(f, "name"), direction: (f.get("direction") as string | null) ?? undefined,
  places: f.getAll("places").map(String), needsComment: f.get("needsComment") === "on",
});

export async function createCostCentreAction(f: FormData) {
  const companyId = str(f, "companyId");
  const c = await requireAction("cash", "approve", companyId);
  await attempt("/lists", () => svc.createCostCentre(getDb(), c.user.id, { companyId, code: str(f, "code"), name: str(f, "name"), kind: str(f, "kind") }));
}

export async function archiveCostCentreAction(f: FormData) {
  const c = await requireAction("cash", "approve");
  await attempt("/lists", () => svc.setCostCentreArchived(getDb(), c.user.id, str(f, "id"), f.get("archived") === "1"));
}

export async function createEntryTypeAction(f: FormData) {
  const c = await requireAction("cash", "approve");
  await attempt("/lists", () => svc.createEntryType(getDb(), c.user.id, entry(f)));
}

export async function updateEntryTypeAction(f: FormData) {
  const c = await requireAction("cash", "approve");
  await attempt("/lists", () => svc.updateEntryType(getDb(), c.user.id, str(f, "id"), entry(f)));
}

export async function archiveEntryTypeAction(f: FormData) {
  const c = await requireAction("cash", "approve");
  await attempt("/lists", () => svc.setEntryTypeArchived(getDb(), c.user.id, str(f, "id"), f.get("archived") === "1"));
}

export async function setAccountCompaniesAction(f: FormData) {
  const c = await requireAction("cash", "approve");
  await attempt("/lists", () => svc.setAccountCompanies(getDb(), c.user.id, str(f, "id"), f.getAll("companyIds").map(String)));
}
