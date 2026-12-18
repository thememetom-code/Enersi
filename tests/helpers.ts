import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "@/db/client";
import { companies, roles, userCompanyRoles, users } from "@/db/schema";
import { hashPassword } from "@/domain/auth/password";

export async function companyId(db: Db, code: "enersi" | "metal-flow" | "owner"): Promise<string> {
  const [c] = await db.select({ id: companies.id }).from(companies).where(eq(companies.code, code));
  return c!.id;
}

export async function roleId(db: Db, code: string): Promise<string> {
  const [r] = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, code));
  if (!r) throw new Error(`no role ${code}`);
  return r.id;
}

let cachedHash: string | undefined;
/** A user made directly in the database (as a migration would), with roles. Password: "correct horse 1". */
export async function makeUser(db: Db, grants: { company: "enersi" | "metal-flow" | "owner"; role: string }[] = [], name = "Test User") {
  cachedHash ??= await hashPassword("correct horse 1");
  const email = `u-${randomUUID().slice(0, 8)}@test.uz`;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.source', 'system', true)`);
    const [u] = await tx.insert(users).values({ fullName: name, email, passwordHash: cachedHash! }).returning();
    for (const g of grants) {
      await tx.insert(userCompanyRoles).values({ userId: u!.id, companyId: await companyId(db, g.company), roleId: await roleId(db, g.role) });
    }
    return u!;
  });
}
