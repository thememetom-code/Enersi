import { eq, sql } from "drizzle-orm";
import { createDb, createPool } from "../src/db/client";
import { cashAccounts, companies, roles, userCompanyRoles, users } from "../src/db/schema";
import { hashPassword } from "../src/domain/auth/password";

export const E2E_CASHIER = { email: "e2e-cashier@enersi.test", password: "e2e-cashier-pass" };
export const E2E_KASSA = "E2E касса";

/** A Metal Flow cashier to sign in with (no authenticator code needed for that role), and a Metal Flow kassa. */
export default async function setup() {
  const pool = createPool();
  const db = createDb(pool);
  try {
    const [existing] = await db.select().from(users).where(eq(users.email, E2E_CASHIER.email));
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.source', 'system', true)`);
      const [metalFlow] = await tx.select().from(companies).where(eq(companies.code, "metal-flow"));
      await tx.insert(cashAccounts).values({ legacyId: "e2e-kassa", name: E2E_KASSA, kind: "cash", ownership: "company", companyId: metalFlow!.id }).onConflictDoNothing();
      const hash = await hashPassword(E2E_CASHIER.password);
      if (existing) {
        await tx.update(users).set({ passwordHash: hash, failedAttempts: 0, lockedUntil: null }).where(eq(users.id, existing.id));
        return;
      }
      const [u] = await tx.insert(users).values({ fullName: "E2E Кассир", email: E2E_CASHIER.email, passwordHash: hash }).returning();
      const [metal] = await tx.select().from(companies).where(eq(companies.code, "metal-flow"));
      const [cashier] = await tx.select().from(roles).where(eq(roles.code, "cashier"));
      await tx.insert(userCompanyRoles).values({ userId: u!.id, companyId: metal!.id, roleId: cashier!.id });
    });
  } finally {
    await pool.end();
  }
}
