import { and, eq, isNull } from "drizzle-orm";
import { type Db, withActor } from "@/db/client";
import { settings } from "@/db/schema";

/**
 * Group-wide switch that stops asking anyone for an authenticator code at sign-in.
 * Kept as one global row in core.settings; every change lands in the change history.
 * Stays off until someone turns it back on.
 */
const KEY = "sign_in_codes_off";
const SINCE = "2000-01-01";

type Value = { off: boolean };

async function row(db: Db) {
  const [r] = await db.select().from(settings)
    .where(and(eq(settings.key, KEY), eq(settings.scopeType, "global"), isNull(settings.archivedAt)))
    .limit(1);
  return r;
}

/** True while codes are switched off for everyone. */
export async function signInCodesOff(db: Db): Promise<{ off: boolean; since: Date | null }> {
  const r = await row(db);
  const off = (r?.value as Value | undefined)?.off === true;
  return { off, since: off ? r!.updatedAt : null };
}

export async function setSignInCodesOff(db: Db, actorId: string, off: boolean): Promise<void> {
  await withActor(db, { userId: actorId }, async (tx) => {
    const [r] = await tx.select({ id: settings.id }).from(settings)
      .where(and(eq(settings.key, KEY), eq(settings.scopeType, "global"), isNull(settings.archivedAt)))
      .limit(1);
    const value: Value = { off };
    if (r) await tx.update(settings).set({ value, updatedAt: new Date() }).where(eq(settings.id, r.id));
    else await tx.insert(settings).values({ key: KEY, scopeType: "global", value, validFrom: SINCE });
  });
}
