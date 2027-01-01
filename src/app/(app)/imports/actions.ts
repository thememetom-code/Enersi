"use server";

// Imports need the same right as adding a record by hand on that page.

import { getDb } from "@/db/client";
import { IMPORT_KINDS, type ImportKind } from "@/db/schema";
import { UserError } from "@/domain/errors";
import { applyBatch, createBatch, discardBatch } from "@/domain/imports/batch";
import { requireAction } from "@/server/auth";
import { attempt, str } from "@/server/forms";
import { IMPORTS, importCtx } from "@/server/imports";

function kindOf(f: FormData): ImportKind {
  const k = str(f, "kind");
  if (!(IMPORT_KINDS as readonly string[]).includes(k)) throw new Error("bad kind");
  return k as ImportKind;
}

export async function uploadImportAction(f: FormData) {
  const kind = kindOf(f);
  const { spec, area, base } = IMPORTS[kind];
  await attempt(`${base}/import`, async () => {
    const c = await requireAction(area, "create");
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("io.bad_file");
    const id = await createBatch(getDb(), c.user.id, spec, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }, importCtx(c.access, kind));
    return `${base}/import/${id}`;
  });
}

export async function applyImportAction(f: FormData) {
  const kind = kindOf(f);
  const { spec, area, base } = IMPORTS[kind];
  const id = str(f, "id");
  await attempt(`${base}/import/${id}`, async () => {
    const c = await requireAction(area, "create");
    await applyBatch(getDb(), c.user.id, spec, id, importCtx(c.access, kind));
  });
}

export async function discardImportAction(f: FormData) {
  const kind = kindOf(f);
  const { area, base } = IMPORTS[kind];
  const id = str(f, "id");
  await attempt(`${base}/import/${id}`, async () => {
    const c = await requireAction(area, "create");
    await discardBatch(getDb(), c.user.id, kind, id, importCtx(c.access, kind));
  });
}
