import { and, asc, count, eq, ilike, inArray, isNotNull, isNull, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, withActor } from "@/db/client";
import { PROJECT_KINDS, companies, projects, regions, users } from "@/db/schema";
import { type ListSpec, type ListState, isUuid, likeText, oneOf } from "@/lib/list";
import { UserError } from "./errors";

export const PAGE_SIZE = 50;
const MAX_EXPORT = 50_000;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** Old statuses that mean the project is finished or cancelled; every other project counts as active. */
const CLOSED = /closed|complete|done|finished|cancel|archiv|yopil|ёпил|якун|бекор/i;
export const isActiveProject = (p: { archivedAt: Date | null; legacyStatus: string | null }) => !p.archivedAt && !CLOSED.test(p.legacyStatus ?? "");

export const PROJECT_LIST: ListSpec<"status" | "company" | "kind" | "head" | "region"> = {
  sorts: ["name", "company", "status", "createdAt"],
  defaultSort: "name",
  filters: {
    status: oneOf("active", "closed", "archived", "all"), company: isUuid, kind: oneOf(...PROJECT_KINDS, "none"),
    head: (v) => v === "none" || v === "any" || isUuid(v), region: (v) => v === "none" || isUuid(v),
  },
};

const CLOSED_SQL = sql`coalesce(${projects.legacyStatus}, '') ~* ${CLOSED.source}`;

/** The projects in the companies this person sees, as filtered on screen; `all` gives every row (for export). */
export async function listProjects(db: Db, companyIds: string[], s: ListState<"status" | "company" | "kind" | "head" | "region">, opts: { all?: boolean } = {}) {
  if (companyIds.length === 0) return { rows: [], total: 0, page: s.page, pageSize: PAGE_SIZE };
  const head = alias(users, "head");
  const f = s.f;
  const where = and(
    inArray(projects.companyId, companyIds),
    f.status === "archived" ? isNotNull(projects.archivedAt)
      : f.status === "all" ? undefined
      : f.status === "closed" ? and(isNull(projects.archivedAt), CLOSED_SQL)
      : f.status === "active" ? and(isNull(projects.archivedAt), not(CLOSED_SQL))
      : isNull(projects.archivedAt),
    f.company ? eq(projects.companyId, f.company) : undefined,
    f.kind === "none" ? isNull(projects.kind) : f.kind ? eq(projects.kind, f.kind as ProjectKind) : undefined,
    f.head === "none" ? isNull(projects.headUserId) : f.head === "any" ? isNotNull(projects.headUserId) : f.head ? eq(projects.headUserId, f.head) : undefined,
    f.region === "none" ? isNull(projects.regionId) : f.region ? eq(projects.regionId, f.region) : undefined,
    s.q ? or(ilike(projects.name, likeText(s.q)), ilike(projects.managerName, likeText(s.q)), ilike(projects.siteAddress, likeText(s.q))) : undefined,
  );
  const col = s.sort === "company" ? sql`coalesce(${companies.shortName}, ${companies.name})` : s.sort === "status" ? projects.legacyStatus : s.sort === "createdAt" ? projects.createdAt : projects.name;
  const order = [s.dir === "desc" ? sql`${col} desc nulls last` : sql`${col} asc nulls last`, asc(projects.name), asc(projects.id)];
  const q = db.select({ p: projects, companyName: companies.shortName, companyFull: companies.name, headName: head.fullName, regionName: regions.name })
    .from(projects)
    .innerJoin(companies, eq(companies.id, projects.companyId))
    .leftJoin(head, eq(head.id, projects.headUserId))
    .leftJoin(regions, eq(regions.id, projects.regionId))
    .where(where).orderBy(...order);
  const [rows, [total]] = await Promise.all([
    opts.all ? q.limit(MAX_EXPORT) : q.limit(PAGE_SIZE).offset((s.page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(projects).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r.p, companyName: r.companyName ?? r.companyFull, headName: r.headName, regionName: r.regionName, active: isActiveProject(r.p) })), total: total?.n ?? 0, page: s.page, pageSize: PAGE_SIZE };
}

/** People who head at least one project, for the filter. */
export async function listProjectHeads(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  return db.selectDistinct({ id: users.id, name: users.fullName }).from(projects).innerJoin(users, eq(users.id, projects.headUserId))
    .where(inArray(projects.companyId, companyIds)).orderBy(asc(users.fullName));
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
