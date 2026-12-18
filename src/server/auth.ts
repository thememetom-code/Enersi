import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { type Access, can, loadAccess } from "@/domain/access/access";
import type { Action, Area } from "@/domain/access/areas";
import { getSession } from "@/domain/auth/session";
import { type Locale, type T, makeT } from "@/lib/i18n";
import type { ThemeName } from "@/lib/themes";

export const SESSION_COOKIE = "enersi_session";
export const LOCALE_COOKIE = "enersi_locale";

export async function setSessionCookie(token: string, hours: number) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: hours * 3600,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientInfo() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"), userAgent: h.get("user-agent") };
}

/** The signed-in person (full session) with their rights, once per request. */
export const current = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = getDb();
  const s = await getSession(db, token);
  if (!s || s.stage !== "full") return null;
  const access = await loadAccess(db, s.user.id);
  const locale = s.user.locale as Locale;
  return { user: s.user, access, locale, theme: s.user.theme as ThemeName, t: makeT(locale) };
});

export type Current = NonNullable<Awaited<ReturnType<typeof current>>>;

/** For pages: signed in and allowed, or redirected / 404. */
export async function requirePage(area: Area, action: Action = "view"): Promise<Current> {
  const c = await current();
  if (!c) redirect("/sign-in");
  if (!can(c.access, area, action)) notFound();
  return c;
}

/** For server actions: same check, but throws (a forged form post gets nothing). */
export async function requireAction(area: Area, action: Action, companyId?: string): Promise<Current> {
  const c = await current();
  if (!c) redirect("/sign-in");
  if (!can(c.access, area, action, companyId)) throw new Error("forbidden");
  return c;
}

export function canDo(access: Access, area: Area, action: Action, companyId?: string) {
  return can(access, area, action, companyId);
}

/** Locale for pages before sign-in: the cookie set by the script switch. */
export async function guestT(): Promise<{ t: T; locale: Locale }> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = v === "latn" ? "latn" : "cyrl";
  return { t: makeT(locale), locale };
}
