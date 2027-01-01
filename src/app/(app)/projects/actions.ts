"use server";

import { getDb } from "@/db/client";
import * as svc from "@/domain/projects";
import { requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";

export async function updateProjectAction(f: FormData) {
  const id = str(f, "id");
  const p = await svc.getProject(getDb(), id);
  if (!p) throw new Error("not found");
  // Rights count in the project's own company.
  const c = await requireAction("projects", "create", p.companyId);
  await attempt(`/projects/${id}`, () => svc.updateProject(getDb(), c.user.id, id, {
    kind: opt(f, "kind"), headUserId: opt(f, "headUserId"), managerName: opt(f, "managerName"), siteAddress: opt(f, "siteAddress"), regionId: opt(f, "regionId"),
  }));
}
