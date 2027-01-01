"use server";

import { getDb } from "@/db/client";
import * as svc from "@/domain/catalog";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

export async function createItemAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  await attempt("/catalog/new", async () => `/catalog/${await svc.createItem(getDb(), c.user.id, { name: str(f, "name"), sku: opt(f, "sku"), categoryId: opt(f, "categoryId"), baseUnit: str(f, "baseUnit"), ikpu: opt(f, "ikpu") })}`);
}

export async function updateItemAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  const id = str(f, "id");
  await attempt(`/catalog/${id}`, () => svc.updateItem(getDb(), c.user.id, id, { name: str(f, "name"), sku: opt(f, "sku"), categoryId: opt(f, "categoryId"), ikpu: opt(f, "ikpu") }));
}

export async function archiveItemAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  const id = str(f, "id");
  await attempt(`/catalog/${id}`, () => svc.setItemArchived(getDb(), c.user.id, id, f.get("archived") === "1"));
}

export async function addConversionAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  const id = str(f, "itemId");
  await attempt(`/catalog/${id}`, () => svc.addConversion(getDb(), c.user.id, id, str(f, "unit"), str(f, "factor")));
}

export async function archiveConversionAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  await attempt(`/catalog/${str(f, "itemId")}`, () => svc.archiveConversion(getDb(), c.user.id, str(f, "id")));
}

export async function createCategoryAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  await attempt("/catalog", () => svc.createCategory(getDb(), c.user.id, str(f, "name"), opt(f, "parentId")));
}

export async function resolveIssueAction(f: FormData) {
  const c = await requireAction("catalog", "create");
  await attempt(str(f, "back") === "item" ? `/catalog/${str(f, "itemId")}` : "/catalog/issues", () => svc.resolveUnitIssue(getDb(), c.user.id, str(f, "id")));
}
