import { and, asc, count, eq, ilike, inArray, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, withActor } from "@/db/client";
import { PROJECT_KINDS, companies, projects, regions, users } from "@/db/schema";
import { UserError } from "./errors";

export const PAGE_SIZE = 50;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** Old statuses that mean the project is finished or cancelled; every other project counts as active. */
const CLOSED = /closed|complete|done|finished|cancel|archiv|yopil|ёпил|якун|бекор/i;
export const isActiveProject = (p: { archivedAt: Date | null; legacyStatus: string | null }) => !p.archivedAt && !CLOSED.test(p.legacyStatus ?? "");

export async function listProjects(db: Db, companyIds: string[], opts: { q?: string; archived?: boolean; noHead?: boolean; page?: number } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  if (companyIds.length === 0) return { rows: [], total: 0, page, pageSize: PAGE_SIZE };
  const head = alias(users, "head");
  const where = and(
    inArray(projects.companyId, companyIds),
    opts.archived ? isNotNull(projects.archivedAt) : isNull(projects.archivedAt),
    opts.noHead ? isNull(projects.headUserId) : undefined,
    opts.q?.trim() ? ilike(projects.name, `%${opts.q.trim()}%`) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db.select({ p: projects, companyName: companies.shortName, companyFull: companies.name, headName: head.fullName, regionName: regions.name })
      .from(projects)
      .innerJoin(companies, eq(companies.id, projects.companyId))
      .leftJoin(head, eq(head.id, projects.headUserId))
      .leftJoin(regions, eq(regions.id, projects.regionId))
      .where(where).orderBy(asc(projects.name)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(projects).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r.p, companyName: r.companyName ?? r.companyFull, headName: r.headName, regionName: r.regionName, active: isActiveProject(r.p) })), total: total?.n ?? 0, page, pageSize: PAGE_SIZE };
}

/** Active projects with no head, in the companies this person sees. */
export async function countProjectsWithoutHead(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return 0;
  const rows = await db.select({ archivedAt: projects.archivedAt, legacyStatus: projects.legacyStatus }).from(projects)
    .where(and(inArray(projects.companyId, companyIds), isNull(projects.headUserId), isNull(projects.archivedAt)));
  return rows.filter(isActiveProject).length;
}

export async function getProject(db: Db, id: string) {
  const [p] = await db.select().from(projects).where(eq(projects.id, id));
  return p ?? null;
}

export type ProjectInput = { kind?: string; headUserId?: string; managerName?: string; siteAddress?: string; regionId?: string };

export async function updateProject(db: Db, actorId: string, id: string, input: ProjectInput) {
  const kind = input.kind || null;
  if (kind && !(PROJECT_KINDS as readonly string[]).includes(kind)) throw new UserError("error.invalid");
  const headUserId = input.headUserId || null;
  if (headUserId) {
    const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, headUserId), isNull(users.archivedAt)));
    if (!u) throw new UserError("error.not_found");
  }
  await withActor(db, { userId: actorId }, (tx) => tx.update(projects).set({
    kind: kind as ProjectKind | null,
    headUserId,
    managerName: input.managerName?.trim() || null,
    siteAddress: input.siteAddress?.trim() || null,
    regionId: input.regionId || null,
  }).where(eq(projects.id, id)));
}

export async function listRegions(db: Db) {
  return db.select().from(regions).where(isNull(regions.archivedAt)).orderBy(asc(regions.name));
}
