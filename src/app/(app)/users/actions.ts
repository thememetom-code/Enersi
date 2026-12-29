"use server";

import { getDb } from "@/db/client";
import { AREAS } from "@/domain/access/areas";
import { setSignInCodesOff } from "@/domain/auth/code-switch";
import * as svc from "@/domain/users";
import { current, requireAction } from "@/server/auth";
import { attempt, opt, str } from "@/server/forms";
import { redirect } from "next/navigation";

function grants(f: FormData): svc.RoleGrant[] {
  return f.getAll("grant").map(String).filter((g) => /^[0-9a-f-]{36}:[0-9a-f-]{36}$/.test(g)).map((g) => {
    const [companyId, roleId] = g.split(":") as [string, string];
    return { companyId, roleId };
  });
}

export async function createUserAction(f: FormData) {
  const c = await requireAction("users", "create");
  await attempt("/users/new", async () => `/users/${await svc.createUser(getDb(), c.user.id, { fullName: str(f, "fullName"), email: opt(f, "email"), phone: opt(f, "phone"), password: String(f.get("password") ?? ""), grants: grants(f) })}`);
}

export async function updateUserAction(f: FormData) {
  const c = await requireAction("users", "create");
  const id = str(f, "id");
  await attempt(`/users/${id}`, async () => {
    await svc.updateUser(getDb(), c.user.id, id, { fullName: str(f, "fullName"), email: opt(f, "email"), phone: opt(f, "phone") });
    await svc.setUserRoles(getDb(), c.user.id, id, grants(f));
  });
}

export async function resetPasswordAction(f: FormData) {
  const c = await requireAction("users", "create");
  const id = str(f, "id");
  await attempt(`/users/${id}`, () => svc.resetPassword(getDb(), c.user.id, id, String(f.get("password") ?? ""), f.get("resetTotp") === "on"));
}

export async function archiveUserAction(f: FormData) {
  const c = await requireAction("users", "create");
  const id = str(f, "id");
  await attempt(`/users/${id}`, () => svc.setUserArchived(getDb(), c.user.id, id, f.get("archived") === "1"));
}

export async function setPermissionsAction(f: FormData) {
  const c = await requireAction("users", "change_approved");
  const roleId = str(f, "roleId");
  await attempt(`/users/permissions#role-${roleId}`, () =>
    svc.setRolePermissions(getDb(), c.user.id, roleId, AREAS.map((area) => ({
      area, view: f.get(`${area}:view`) === "on", create: f.get(`${area}:create`) === "on", approve: f.get(`${area}:approve`) === "on", changeApproved: f.get(`${area}:change_approved`) === "on",
    }))));
}

/** Personal settings: any signed-in person, for themselves only. */
export async function preferencesAction(f: FormData) {
  const c = await current();
  if (!c) redirect("/sign-in");
  const locale = f.get("locale") === "latn" ? "latn" : "cyrl";
  const theme = String(f.get("theme"));
  await attempt("/settings", () => svc.setPreferences(getDb(), c.user.id, { locale, theme: (["navy", "green", "graphite", "violet"] as const).find((x) => x === theme) ?? "navy" }));
}

export async function changePasswordAction(f: FormData) {
  const c = await current();
  if (!c) redirect("/sign-in");
  await attempt("/settings", () => svc.changeOwnPassword(getDb(), c.user.id, String(f.get("current") ?? ""), String(f.get("next") ?? "")));
}

/** Switch authenticator codes at sign-in off (or back on) for everyone. */
export async function signInCodesAction(f: FormData) {
  const c = await requireAction("settings", "approve");
  await attempt("/settings", () => setSignInCodesOff(getDb(), c.user.id, f.get("off") === "1"));
}
