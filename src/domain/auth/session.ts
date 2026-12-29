import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { type Db, withActor } from "@/db/client";
import { sessions, signInEvents, users } from "@/db/schema";
import { parseIdentifier } from "../identifiers";
import { loadAccess, requiresTotp } from "../access/access";
import { dummyHash, verifyPassword } from "./password";
import { signInCodesOff } from "./code-switch";
import { checkTotp, newTotpSecret } from "./totp";

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
export const SESSION_HOURS = 12;
export const PENDING_MINUTES = 10;

export type SignInResult =
  | { ok: true; token: string; stage: "full" | "totp" | "totp_setup" }
  | { ok: false; reason: "invalid" | "locked" };

type Client = { ip?: string | null; userAgent?: string | null };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function record(db: Db, e: { userId: string | null; identifier: string; success: boolean; reason: string } & Client) {
  await db.insert(signInEvents).values({
    userId: e.userId, identifier: e.identifier.slice(0, 200), success: e.success, reason: e.reason, ip: e.ip ?? null, userAgent: e.userAgent?.slice(0, 300) ?? null,
  });
}

async function newSession(db: Db, userId: string, stage: "full" | "totp" | "totp_setup", c: Client): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const minutes = stage === "full" ? SESSION_HOURS * 60 : PENDING_MINUTES;
  await db.insert(sessions).values({
    tokenHash: sha256(token), userId, stage, expiresAt: new Date(Date.now() + minutes * 60_000), ip: c.ip ?? null, userAgent: c.userAgent?.slice(0, 300) ?? null,
  });
  return token;
}

/** Step 1: login and password. Wrong passwords count towards a lock; every attempt is recorded. */
export async function signIn(db: Db, identifier: string, password: string, client: Client = {}): Promise<SignInResult> {
  const id = parseIdentifier(identifier);
  const [user] = id
    ? await db.select().from(users).where("email" in id ? eq(users.email, id.email) : eq(users.phone, id.phone)).limit(1)
    : [];

  if (!user || user.archivedAt) {
    await verifyPassword(await dummyHash(), password);
    await record(db, { userId: user?.id ?? null, identifier, success: false, reason: user ? "archived" : "unknown_login", ...client });
    return { ok: false, reason: "invalid" };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await record(db, { userId: user.id, identifier, success: false, reason: "locked", ...client });
    return { ok: false, reason: "locked" };
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    const attempts = user.failedAttempts + 1;
    const lock = attempts >= MAX_FAILED_ATTEMPTS;
    await withActor(db, { source: "system" }, (tx) =>
      tx.update(users).set({
        failedAttempts: lock ? 0 : attempts,
        lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : user.lockedUntil,
      }).where(eq(users.id, user.id)),
    );
    await record(db, { userId: user.id, identifier, success: false, reason: lock ? "wrong_password_locked" : "wrong_password", ...client });
    return { ok: false, reason: lock ? "locked" : "invalid" };
  }

  if (user.failedAttempts > 0 || user.lockedUntil) {
    await withActor(db, { source: "system" }, (tx) => tx.update(users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(users.id, user.id)));
  }
  const needsTotp = requiresTotp(await loadAccess(db, user.id)) && !(await signInCodesOff(db)).off;
  const stage = !needsTotp ? "full" : user.totpEnabledAt ? "totp" : "totp_setup";
  await record(db, { userId: user.id, identifier, success: stage === "full", reason: stage === "full" ? "ok" : "password_ok_code_needed", ...client });
  return { ok: true, token: await newSession(db, user.id, stage, client), stage };
}

export type SessionInfo = {
  sessionId: string;
  stage: "full" | "totp" | "totp_setup";
  user: typeof users.$inferSelect;
};

export async function getSession(db: Db, token: string | undefined): Promise<SessionInfo | null> {
  if (!token) return null;
  const [row] = await db
    .select({ s: sessions, u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()), isNull(users.archivedAt)))
    .limit(1);
  if (!row) return null;
  return { sessionId: row.s.id, stage: row.s.stage, user: row.u };
}

export async function signOut(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, sha256(token)));
}

/** End every session of a person, e.g. when archived or the password is reset. */
export async function revokeAllSessions(db: Db, userId: string): Promise<void> {
  await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

/** First authenticator setup: returns the secret to show as a QR code (kept until a code confirms it). */
export async function beginTotpSetup(db: Db, info: SessionInfo): Promise<string> {
  if (info.stage !== "totp_setup") throw new Error("not in setup");
  if (info.user.totpSecret && !info.user.totpEnabledAt) return info.user.totpSecret;
  const secret = newTotpSecret();
  await withActor(db, { userId: info.user.id }, (tx) => tx.update(users).set({ totpSecret: secret }).where(eq(users.id, info.user.id)));
  return secret;
}

/**
 * Step 2: the authenticator code. Turns a pending session into a full one.
 * Wrong codes count towards the same lock as wrong passwords.
 */
export async function completeTotp(db: Db, token: string, code: string, client: Client = {}): Promise<{ ok: true; token: string } | { ok: false; reason: "invalid" | "locked" | "expired" }> {
  const info = await getSession(db, token);
  if (!info || info.stage === "full") return { ok: false, reason: "expired" };
  const u = info.user;
  if (u.lockedUntil && u.lockedUntil > new Date()) return { ok: false, reason: "locked" };
  const step = u.totpSecret ? checkTotp(u.totpSecret, code, u.totpLastStep) : null;
  const label = u.email ?? u.phone ?? u.id;
  if (step === null) {
    const attempts = u.failedAttempts + 1;
    const lock = attempts >= MAX_FAILED_ATTEMPTS;
    await withActor(db, { source: "system" }, (tx) =>
      tx.update(users).set({ failedAttempts: lock ? 0 : attempts, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : u.lockedUntil }).where(eq(users.id, u.id)),
    );
    if (lock) await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, info.sessionId));
    await record(db, { userId: u.id, identifier: label, success: false, reason: lock ? "wrong_code_locked" : "wrong_code", ...client });
    return { ok: false, reason: lock ? "locked" : "invalid" };
  }
  await withActor(db, { userId: u.id }, (tx) =>
    tx.update(users).set({
      totpLastStep: step, failedAttempts: 0,
      ...(info.stage === "totp_setup" ? { totpEnabledAt: new Date() } : {}),
    }).where(eq(users.id, u.id)),
  );
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, info.sessionId));
  await record(db, { userId: u.id, identifier: label, success: true, reason: info.stage === "totp_setup" ? "ok_code_set_up" : "ok", ...client });
  return { ok: true, token: await newSession(db, u.id, "full", client) };
}
