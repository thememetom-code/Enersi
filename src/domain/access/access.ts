import { and, eq, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db/client";
import { companies, permissions, roles, userCompanyRoles } from "@/db/schema";
import { type Action, type Area, MONEY_AREAS } from "./areas";

export type Rights = { view: boolean; create: boolean; approve: boolean; change_approved: boolean };
export type CompanyAccess = { companyId: string; companyName: string; companyKind: "company" | "owner"; roles: string[]; rights: Map<Area, Rights> };
export type Access = { userId: string; companies: CompanyAccess[] };

const NONE: Rights = { view: false, create: false, approve: false, change_approved: false };

/** Everything a person may do, per company, from their active roles. */
export async function loadAccess(db: DbOrTx, userId: string): Promise<Access> {
  const rows = await db
    .select({
      companyId: companies.id,
      companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`,
      companyKind: companies.kind,
      role: roles.code,
      area: permissions.area,
      view: permissions.canView,
      create: permissions.canCreate,
      approve: permissions.canApprove,
      changeApproved: permissions.canChangeApproved,
    })
    .from(userCompanyRoles)
    .innerJoin(companies, and(eq(companies.id, userCompanyRoles.companyId), isNull(companies.archivedAt)))
    .innerJoin(roles, and(eq(roles.id, userCompanyRoles.roleId), isNull(roles.archivedAt)))
    .leftJoin(permissions, and(eq(permissions.roleId, roles.id), isNull(permissions.archivedAt)))
    .where(and(eq(userCompanyRoles.userId, userId), isNull(userCompanyRoles.archivedAt)));

  const byCompany = new Map<string, CompanyAccess>();
  for (const r of rows) {
    let c = byCompany.get(r.companyId);
    if (!c) {
      c = { companyId: r.companyId, companyName: r.companyName, companyKind: r.companyKind, roles: [], rights: new Map() };
      byCompany.set(r.companyId, c);
    }
    if (!c.roles.includes(r.role)) c.roles.push(r.role);
    if (r.area) {
      const prev = c.rights.get(r.area as Area) ?? NONE;
      c.rights.set(r.area as Area, {
        view: prev.view || !!r.view,
        create: prev.create || !!r.create,
        approve: prev.approve || !!r.approve,
        change_approved: prev.change_approved || !!r.changeApproved,
      });
    }
  }
  const list = [...byCompany.values()].sort((a, b) => a.companyName.localeCompare(b.companyName));
  return { userId, companies: list };
}

/**
 * May this person do `action` in `area`?
 * With a company: only that company's roles count. Without: any company's (for shared lists).
 */
export function can(access: Access, area: Area, action: Action, companyId?: string): boolean {
  return access.companies.some(
    (c) => (companyId === undefined || c.companyId === companyId) && (c.rights.get(area)?.[action] ?? false),
  );
}

/** Companies whose records in `area` this person may see. */
export function visibleCompanyIds(access: Access, area: Area): string[] {
  return access.companies.filter((c) => c.rights.get(area)?.view).map((c) => c.companyId);
}

export function hasRole(access: Access, role: string): boolean {
  return access.companies.some((c) => c.roles.includes(role));
}

/** The owner and anyone who can approve money must also enter an authenticator code. */
export function requiresTotp(access: Access): boolean {
  return hasRole(access, "owner") || MONEY_AREAS.some((a) => can(access, a, "approve"));
}
