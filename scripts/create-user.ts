/**
 * Create a login from the command line — used once, for the first owner. Everyone else is added in the app.
 *   pnpm user:create --name "Full Name" --email you@example.uz --role owner [--company enersi,metal-flow,owner] [--only-if-no-users]
 * Prints a generated temporary password unless PASSWORD is set in the environment.
 */
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { inArray, eq, sql } from "drizzle-orm";
import { createDb, createPool } from "../src/db/client";
import { companies, roles, userCompanyRoles, users } from "../src/db/schema";
import { hashPassword } from "../src/domain/auth/password";
import { normalizeEmail, normalizePhone } from "../src/domain/identifiers";

const { values } = parseArgs({ options: { name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, role: { type: "string", default: "owner" }, company: { type: "string" }, "only-if-no-users": { type: "boolean", default: false } } });
if (!values.name || (!values.email && !values.phone)) {
  console.error('usage: create-user --name "Full Name" (--email x | --phone y) [--role owner] [--company enersi,metal-flow,owner]');
  process.exit(2);
}
const pool = createPool();
const db = createDb(pool);
try {
  if (values["only-if-no-users"]) {
    const [{ n }] = (await pool.query<{ n: string }>("select count(*) n from core.users")).rows as [{ n: string }];
    if (Number(n) > 0) { console.log("users already exist; nothing created"); process.exit(0); }
  }
  const password = process.env.PASSWORD?.trim() || randomBytes(12).toString("base64url");
  const [role] = await db.select().from(roles).where(eq(roles.code, values.role!));
  if (!role) throw new Error(`no role ${values.role}`);
  const codes = values.company ? values.company.split(",") : (await db.select({ code: companies.code }).from(companies)).map((c) => c.code);
  const comps = await db.select().from(companies).where(inArray(companies.code, codes));
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.source', 'system', true)`);
    const [u] = await tx.insert(users).values({
      fullName: values.name!, email: values.email ? normalizeEmail(values.email) : null, phone: values.phone ? normalizePhone(values.phone) : null, passwordHash: await hashPassword(password),
    }).returning({ id: users.id });
    for (const c of comps) await tx.insert(userCompanyRoles).values({ userId: u!.id, companyId: c.id, roleId: role.id });
    return u!.id;
  });
  console.log(JSON.stringify({ id, role: role.code, companies: comps.map((c) => c.code), password: process.env.PASSWORD ? "(from PASSWORD)" : password }));
} finally {
  await pool.end();
}
