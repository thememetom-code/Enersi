"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { SESSION_HOURS, completeTotp, signIn, signOut } from "@/domain/auth/session";
import { LOCALE_COOKIE, SESSION_COOKIE, clearSessionCookie, clientInfo, setSessionCookie } from "@/server/auth";

export async function signInAction(form: FormData) {
  const login = String(form.get("login") ?? "");
  const password = String(form.get("password") ?? "");
  const r = await signIn(getDb(), login, password, await clientInfo());
  if (!r.ok) redirect(`/sign-in?e=${r.reason}`);
  await setSessionCookie(r.token, r.stage === "full" ? SESSION_HOURS : 1);
  redirect(r.stage === "full" ? "/" : r.stage === "totp" ? "/sign-in/code" : "/sign-in/setup");
}

export async function codeAction(form: FormData) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const back = String(form.get("back") ?? "/sign-in/code") === "/sign-in/setup" ? "/sign-in/setup" : "/sign-in/code";
  if (!token) redirect("/sign-in?e=expired");
  const r = await completeTotp(getDb(), token, String(form.get("code") ?? ""), await clientInfo());
  if (!r.ok) {
    if (r.reason === "invalid") redirect(`${back}?e=invalid`);
    await clearSessionCookie();
    redirect(`/sign-in?e=${r.reason}`);
  }
  await setSessionCookie(r.token, SESSION_HOURS);
  redirect("/");
}

export async function signOutAction() {
  await signOut(getDb(), (await cookies()).get(SESSION_COOKIE)?.value);
  await clearSessionCookie();
  redirect("/sign-in");
}

export async function guestLocaleAction(form: FormData) {
  const v = form.get("locale") === "latn" ? "latn" : "cyrl";
  (await cookies()).set(LOCALE_COOKIE, v, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  redirect(String(form.get("back") ?? "/sign-in").startsWith("/sign-in") ? String(form.get("back")) : "/sign-in");
}
