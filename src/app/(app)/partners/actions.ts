"use server";

import { getDb } from "@/db/client";
import * as svc from "@/domain/partners";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

function input(f: FormData): svc.PartnerInput {
  return { name: str(f, "name"), taxId: opt(f, "taxId"), isCustomer: f.get("isCustomer") === "on", isSupplier: f.get("isSupplier") === "on", phone: opt(f, "phone"), address: opt(f, "address"), note: opt(f, "note") };
}

export async function createPartnerAction(f: FormData) {
  const c = await requireAction("partners", "create");
  await attempt("/partners/new", async () => `/partners/${await svc.createPartner(getDb(), c.user.id, input(f))}`);
}

export async function updatePartnerAction(f: FormData) {
  const c = await requireAction("partners", "create");
  const id = str(f, "id");
  await attempt(`/partners/${id}`, () => svc.updatePartner(getDb(), c.user.id, id, input(f)));
}

export async function archivePartnerAction(f: FormData) {
  const c = await requireAction("partners", "create");
  const id = str(f, "id");
  await attempt(`/partners/${id}`, () => svc.setPartnerArchived(getDb(), c.user.id, id, f.get("archived") === "1"));
}

export async function decideDuplicateAction(f: FormData) {
  const c = await requireAction("partners", "create");
  const keep = str(f, "keepId");
  await attempt("/partners/duplicates", () =>
    svc.decideDuplicate(getDb(), c.user.id, str(f, "id"), keep ? { status: "merged", keepId: keep } : { status: "not_duplicate" }));
}
