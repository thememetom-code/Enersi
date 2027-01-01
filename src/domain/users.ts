import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { type Db, withActor } from "@/db/client";
import { companies, legacyUsers, permissions, roles, signInEvents, userCompanyRoles, users } from "@/db/schema";
import { type ListSpec, type ListState, isUuid, likeText, oneOf } from "@/lib/list";
import { UserError } from "./errors";
import { normalizeEmail, normalizePhone } from "./identifiers";
import { MIN_PASSWORD_LENGTH, hashPassword, verifyPassword } from "./auth/password";
import { revokeAllSessions } from "./auth/session";

export type RoleGrant = { companyId: string; roleId: string };

const createSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
  grants: z.array(z.object({ companyId: z.uuid(), roleId: z.uuid() })),
});

function logins(input: { email?: string; phone?: string }) {
  const email = input.email ? normalizeEmail(input.email) : null;
  const phone = input.phone ? normalizePhone(input.phone) : null;
  if (input.email && !email) throw new UserError("error.email");
  if (input.phone && !phone) throw new UserError("error.phone");
  if (!email && !phone) throw new UserError("error.login_required");
  return { email, phone };
}

async function assertFree(db: Db, email: string | null, phone: string | null, exceptId?: string) {
  for (const [col, v] of [[users.email, email], [users.phone, phone]] as const) {
    if (!v) continue;
    const [other] = await db.select({ id: users.id }).from(users).where(eq(col, v)).limit(1);
    if (other && other.id !== exceptId) throw new UserError("error.login_taken");
  }
}

export async function createUser(db: Db, actorId: string, input: z.input<typeof createSchema>): Promise<string> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    throw new UserError(field === "password" ? "error.password_short" : "error.invalid", { min: MIN_PASSWORD_LENGTH });
  }
  const v = parsed.data;
  const { email, phone } = logins(v);
  await assertFree(db, email, phone);
  const passwordHash = await hashPassword(v.password);
  return withActor(db, { userId: actorId }, async (tx) => {
    const [u] = await tx.insert(users).values({ fullName: v.fullName, email, phone, passwordHash }).returning({ id: users.id });
    if (v.grants.length) await tx.insert(userCompanyRoles).values(v.grants.map((g) => ({ userId: u!.id, ...g })));
    return u!.id;
  });
}

export async function updateUser(db: Db, actorId: string, userId: string, input: { fullName: string; email?: string; phone?: string }) {
  const fullName = input.fullName.trim();
  if (fullName.length < 2) throw new UserError("error.invalid");
  const { email, phone } = logins(input);
  await assertFree(db, email, phone, userId);
  await withActor(db, { userId: actorId }, (tx) => tx.update(users).set({ fullName, email, phone }).where(eq(users.id, userId)));
}

/** Make a person's active roles exactly `grants`: removed ones are archived, new ones added. */
export async function setUserRoles(db: Db, actorId: string, userId: string, grants: RoleGrant[]) {
  if (actorId === userId) {
    // Nobody removes their own owner role by accident.
    const [ownerRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, "owner"));
    const had = await db.select().from(userCompanyRoles).where(and(eq(userCompanyRoles.userId, userId), eq(userCompanyRoles.roleId, ownerRole!.id), isNull(userCompanyRoles.archivedAt)));
    if (had.length && !grants.some((g) => g.roleId === ownerRole!.id)) throw new UserError("error.own_owner_role");
  }
  await withActor(db, { userId: actorId }, async (tx) => {
    const current = await tx.select().from(userCompanyRoles).where(and(eq(userCompanyRoles.userId, userId), isNull(userCompanyRoles.archivedAt)));
    const key = (g: RoleGrant) => `${g.companyId}:${g.roleId}`;
    const wanted = new Set(grants.map(key));
    const have = new Set(current.map(key));
    const remove = current.filter((c) => !wanted.has(key(c))).map((c) => c.id);
    if (remove.length) await tx.update(userCompanyRoles).set({ archivedAt: new Date() }).where(inArray(userCompanyRoles.id, remove));
    const add = grants.filter((g) => !have.has(key(g)));
    if (add.length) await tx.insert(userCompanyRoles).values(add.map((g) => ({ userId, ...g })));
  });
}

export async function setUserArchived(db: Db, actorId: string, userId: string, archived: boolean) {
  if (actorId === userId && archived) throw new UserError("error.archive_self");
  await withActor(db, { userId: actorId }, (tx) => tx.update(users).set({ archivedAt: archived ? new Date() : null }).where(eq(users.id, userId)));
  if (archived) await revokeAllSessions(db, userId);
}

/** Owner sets a new temporary password; the person's sessions end. Optionally clears the authenticator. */
export async function resetPassword(db: Db, actorId: string, userId: string, password: string, resetTotp = false) {
  if (password.length < MIN_PASSWORD_LENGTH) throw new UserError("error.password_short", { min: MIN_PASSWORD_LENGTH });
  const passwordHash = await hashPassword(password);
  await withActor(db, { userId: actorId }, (tx) =>
    tx.update(users).set({ passwordHash, failedAttempts: 0, lockedUntil: null, ...(resetTotp ? { totpSecret: null, totpEnabledAt: null, totpLastStep: null } : {}) }).where(eq(users.id, userId)),
  );
  await revokeAllSessions(db, userId);
}

export async function changeOwnPassword(db: Db, userId: string, current: string, next: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u || !(await verifyPassword(u.passwordHash, current))) throw new UserError("error.wrong_current_password");
  if (next.length < MIN_PASSWORD_LENGTH) throw new UserError("error.password_short", { min: MIN_PASSWORD_LENGTH });
  const passwordHash = await hashPassword(next);
  await withActor(db, { userId }, (tx) => tx.update(users).set({ passwordHash }).where(eq(users.id, userId)));
}

export async function setPreferences(db: Db, userId: string, prefs: { locale?: "cyrl" | "latn"; theme?: "navy" | "green" | "graphite" | "violet" }) {
  await withActor(db, { userId }, (tx) => tx.update(users).set(prefs).where(eq(users.id, userId)));
}

export async function listUsers(db: Db) {
  const list = await db.select().from(users).orderBy(asc(users.fullName));
  const grants = await db
    .select({ userId: userCompanyRoles.userId, companyId: companies.id, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`, roleId: roles.id, roleCode: roles.code, roleName: roles.name })
    .from(userCompanyRoles)
    .innerJoin(companies, eq(companies.id, userCompanyRoles.companyId))
    .innerJoin(roles, eq(roles.id, userCompanyRoles.roleId))
    .where(isNull(userCompanyRoles.archivedAt));
  return list.map((u) => ({ ...u, grants: grants.filter((g) => g.userId === u.id) }));
}

export const USER_LIST: ListSpec<"role" | "company" | "code" | "status"> = {
  sorts: ["name", "login", "lastSignIn", "createdAt"],
  defaultSort: "name",
  filters: { role: (v) => /^[a-z_]{2,40}$/.test(v), company: isUuid, code: oneOf("on", "off"), status: oneOf("active", "locked", "archived", "all") },
};

/**
 * The people list as filtered on screen, with their roles and last sign-in. Never passwords, codes or secrets:
 * only the columns picked here leave the database.
 */
export async function listPeople(db: Db, s: ListState<"role" | "company" | "code" | "status">) {
  const f = s.f;
  // Spelled out in full: inside a sub-query a bare "id" would mean the sub-query's own table.
  const uid = sql.raw(`"core"."users"."id"`);
  const last = sql<Date | null>`(select max(e.at) from core.sign_in_events e where e.user_id = ${uid} and e.success)`;
  const grantedBy = (cond: ReturnType<typeof sql>) => sql`exists (select 1 from core.user_company_roles g join core.roles r on r.id = g.role_id where g.user_id = ${uid} and g.archived_at is null and ${cond})`;
  const where = and(
    f.status === "archived" ? sql`${users.archivedAt} is not null`
      : f.status === "all" ? undefined
      : f.status === "locked" ? sql`${users.archivedAt} is null and ${users.lockedUntil} > now()`
      : f.status === "active" ? sql`${users.archivedAt} is null and (${users.lockedUntil} is null or ${users.lockedUntil} <= now())`
      : isNull(users.archivedAt),
    f.code === "on" ? sql`${users.totpEnabledAt} is not null` : f.code === "off" ? sql`${users.totpEnabledAt} is null` : undefined,
    f.role ? grantedBy(sql`r.code = ${f.role}`) : undefined,
    f.company ? grantedBy(sql`g.company_id = ${f.company}`) : undefined,
    s.q ? sql`(${users.fullName} ilike ${likeText(s.q)} or ${users.email} ilike ${likeText(s.q)} or ${users.phone} ilike ${likeText(s.q)})` : undefined,
  );
  const col = s.sort === "login" ? sql`coalesce(${users.email}, ${users.phone})` : s.sort === "lastSignIn" ? last : s.sort === "createdAt" ? users.createdAt : users.fullName;
  const list = await db.select({
    id: users.id, fullName: users.fullName, email: users.email, phone: users.phone, totpEnabledAt: users.totpEnabledAt,
    lockedUntil: users.lockedUntil, archivedAt: users.archivedAt, createdAt: users.createdAt, lastSignIn: last,
  }).from(users).where(where).orderBy(s.dir === "desc" ? sql`${col} desc nulls last` : sql`${col} asc nulls last`, asc(users.fullName));
  const ids = list.map((u) => u.id);
  const grants = ids.length === 0 ? [] : await db
    .select({ userId: userCompanyRoles.userId, companyId: companies.id, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`, roleId: roles.id, roleCode: roles.code, roleName: roles.name })
    .from(userCompanyRoles)
    .innerJoin(companies, eq(companies.id, userCompanyRoles.companyId))
    .innerJoin(roles, eq(roles.id, userCompanyRoles.roleId))
    .where(and(isNull(userCompanyRoles.archivedAt), inArray(userCompanyRoles.userId, ids)));
  return list.map((u) => ({ ...u, lastSignIn: u.lastSignIn ? new Date(u.lastSignIn) : null, grants: grants.filter((g) => g.userId === u.id) }));
}

export async function listRoles(db: Db) {
  return db.select({ code: roles.code, name: roles.name }).from(roles).where(isNull(roles.archivedAt)).orderBy(asc(roles.name));
}

// ---------------------------------------------------------------- permissions (owner edits)

export type RightsRow = { area: string; view: boolean; create: boolean; approve: boolean; changeApproved: boolean };

export async function listRolesWithPermissions(db: Db) {
  const rs = await db.select().from(roles).where(isNull(roles.archivedAt)).orderBy(asc(roles.name));
  const ps = await db.select().from(permissions).where(isNull(permissions.archivedAt));
  return rs.map((r) => ({ ...r, permissions: ps.filter((p) => p.roleId === r.id) }));
}

/** Replace one role's rights. Anything beyond "view" implies "view". The owner role always keeps full rights on users. */
export async function setRolePermissions(db: Db, actorId: string, roleId: string, rows: RightsRow[]) {
  const [role] = await db.select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw new UserError("error.not_found");
  if (role.code === "owner") {
    const u = rows.find((r) => r.area === "users");
    if (!u || !u.view || !u.create) throw new UserError("error.own_owner_role");
  }
  await withActor(db, { userId: actorId }, async (tx) => {
    const current = await tx.select().from(permissions).where(and(eq(permissions.roleId, roleId), isNull(permissions.archivedAt)));
    for (const r of rows) {
      const view = r.view || r.create || r.approve || r.changeApproved;
      const values = { canView: view, canCreate: r.create, canApprove: r.approve, canChangeApproved: r.changeApproved };
      const cur = current.find((p) => p.area === r.area);
      if (cur) {
        if (cur.canView !== values.canView || cur.canCreate !== values.canCreate || cur.canApprove !== values.canApprove || cur.canChangeApproved !== values.canChangeApproved) {
          await tx.update(permissions).set(values).where(eq(permissions.id, cur.id));
        }
      } else if (view) {
        await tx.insert(permissions).values({ roleId, area: r.area, ...values });
      }
    }
  });
}

export async function getUser(db: Db, id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  return u ?? null;
}

export async function listLegacyUsers(db: Db) {
  return db.select().from(legacyUsers).orderBy(asc(legacyUsers.name));
}

export async function recentSignIns(db: Db, userId: string, limit = 20) {
  return db.select().from(signInEvents).where(eq(signInEvents.userId, userId)).orderBy(desc(signInEvents.at)).limit(limit);
}
