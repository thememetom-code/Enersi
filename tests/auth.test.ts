import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { changeLog, signInEvents, users } from "@/db/schema";
import { setSignInCodesOff, signInCodesOff } from "@/domain/auth/code-switch";
import { MAX_FAILED_ATTEMPTS, beginTotpSetup, completeTotp, getSession, signIn, signOut } from "@/domain/auth/session";
import { currentTotp } from "@/domain/auth/totp";
import { testDb } from "./db";
import { makeUser } from "./helpers";

const db = testDb();
const PASSWORD = "correct horse 1";

describe("sign-in", () => {
  it("signs a cashier in with the password alone and records it", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "cashier" }]);
    const r = await signIn(db, u.email!.toUpperCase(), PASSWORD, { ip: "10.0.0.1" });
    expect(r).toMatchObject({ ok: true, stage: "full" });
    const s = await getSession(db, (r as { token: string }).token);
    expect(s?.user.id).toBe(u.id);
    const events = await db.select().from(signInEvents).where(eq(signInEvents.userId, u.id));
    expect(events.map((e) => [e.success, e.reason])).toEqual([[true, "ok"]]);
    await signOut(db, (r as { token: string }).token);
    expect(await getSession(db, (r as { token: string }).token)).toBeNull();
  });

  it("gives the same answer for an unknown login and a wrong password", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "cashier" }]);
    expect(await signIn(db, "nobody@test.uz", PASSWORD)).toEqual({ ok: false, reason: "invalid" });
    expect(await signIn(db, u.email!, "wrong password")).toEqual({ ok: false, reason: "invalid" });
  });

  it(`locks the login after ${MAX_FAILED_ATTEMPTS} wrong passwords, even for the right one`, async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "cashier" }]);
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) expect(await signIn(db, u.email!, "nope")).toMatchObject({ reason: "invalid" });
    expect(await signIn(db, u.email!, "nope")).toMatchObject({ reason: "locked" });
    expect(await signIn(db, u.email!, PASSWORD)).toMatchObject({ reason: "locked" });
    const [row] = await db.select().from(users).where(eq(users.id, u.id));
    expect(row!.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it("refuses archived people", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "cashier" }]);
    await withActor(db, { source: "system" }, (tx) => tx.update(users).set({ archivedAt: new Date() }).where(eq(users.id, u.id)));
    expect(await signIn(db, u.email!, PASSWORD)).toEqual({ ok: false, reason: "invalid" });
  });

  it("makes the owner set up and then use an authenticator code", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const first = await signIn(db, u.email!, PASSWORD);
    expect(first).toMatchObject({ ok: true, stage: "totp_setup" });
    const pendingToken = (first as { token: string }).token;
    const pending = await getSession(db, pendingToken);
    const secret = await beginTotpSetup(db, pending!);
    expect(await completeTotp(db, pendingToken, "000000")).toMatchObject({ ok: false, reason: "invalid" });
    const done = await completeTotp(db, pendingToken, currentTotp(secret));
    expect(done.ok).toBe(true);
    expect((await getSession(db, (done as { token: string }).token))?.stage).toBe("full");
    expect(await getSession(db, pendingToken)).toBeNull();

    const second = await signIn(db, u.email!, PASSWORD);
    expect(second).toMatchObject({ ok: true, stage: "totp" });
    // The code just used cannot be used again.
    expect(await completeTotp(db, (second as { token: string }).token, currentTotp(secret))).toMatchObject({ ok: false });
  });

  it("asks an accountant (approves money) for a code, not a warehouse keeper", async () => {
    const acc = await makeUser(db, [{ company: "metal-flow", role: "accountant" }]);
    const wh = await makeUser(db, [{ company: "metal-flow", role: "warehouse" }]);
    expect(await signIn(db, acc.email!, PASSWORD)).toMatchObject({ stage: "totp_setup" });
    expect(await signIn(db, wh.email!, PASSWORD)).toMatchObject({ stage: "full" });
  });
});

describe("switching sign-in codes off for everyone", () => {
  it("lets the owner in with the password alone while off, and asks again once back on", async () => {
    const admin = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const u = await makeUser(db, [{ company: "metal-flow", role: "accountant" }]);
    expect(await signInCodesOff(db)).toEqual({ off: false, since: null });

    await setSignInCodesOff(db, admin.id, true);
    expect((await signInCodesOff(db)).off).toBe(true);
    expect(await signIn(db, u.email!, PASSWORD)).toMatchObject({ ok: true, stage: "full" });
    expect(await signIn(db, admin.email!, PASSWORD)).toMatchObject({ ok: true, stage: "full" });

    await setSignInCodesOff(db, admin.id, false);
    expect(await signInCodesOff(db)).toEqual({ off: false, since: null });
    expect(await signIn(db, u.email!, PASSWORD)).toMatchObject({ ok: true, stage: "totp_setup" });

    const log = await db.select().from(changeLog).where(eq(changeLog.tableName, "settings"));
    expect(log.filter((l) => l.actorUserId === admin.id).length).toBeGreaterThanOrEqual(2);
  });
});
