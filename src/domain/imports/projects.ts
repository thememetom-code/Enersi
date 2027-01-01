import { and, eq, inArray, isNull } from "drizzle-orm";
import { PROJECT_KINDS, companies, projects, regions, userCompanyRoles, users } from "@/db/schema";
import { type Change, type ImportSpec, type Planned, markRepeats } from "./batch";

/**
 * Projects come from the old app each night, so an import only fills in what the new app adds to them:
 * type, head, manager, region and site address. A project is found by name (and company, when two companies
 * have one with the same name), only in the companies where the person may change projects. Nothing is created.
 */
export const PROJECT_FIELDS = [
  { key: "name", heading: "Номи", aliases: ["nomi", "лойиҳа", "loyiha", "проект", "название", "project"], required: true },
  { key: "company", heading: "Компания", aliases: ["kompaniya", "организация", "company"] },
  { key: "kind", heading: "Тури", aliases: ["turi", "тип", "вид", "kind", "type"] },
  { key: "head", heading: "Лойиҳа раҳбари", aliases: ["loyiha rahbari", "раҳбар", "rahbar", "руководитель проекта", "руководитель", "head"] },
  { key: "manager", heading: "Масъул менежер", aliases: ["mas'ul menejer", "менежер", "menejer", "ответственный менеджер", "manager"] },
  { key: "region", heading: "Вилоят", aliases: ["viloyat", "регион", "область", "region"] },
  { key: "siteAddress", heading: "Объект манзили", aliases: ["obyekt manzili", "манзил", "manzil", "адрес объекта", "адрес", "address"] },
];

const KIND_WORDS: Record<string, (typeof PROJECT_KINDS)[number]> = {
  "монтаж": "installation", montaj: "installation", installation: "installation",
  "ишлаб чиқариш": "production", "ishlab chiqarish": "production", "производство": "production", production: "production",
  "иккаласи": "both", ikkalasi: "both", "оба": "both", both: "both", "монтаж ва ишлаб чиқариш": "both",
};
const KIND_NAMES = { installation: "Монтаж", production: "Ишлаб чиқариш", both: "Иккаласи" } as const;
const low = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[ʻʼ‘’`]/g, "'");

export const projectImport: ImportSpec = {
  kind: "projects",
  fields: PROJECT_FIELDS,

  async plan(db, rows, ctx) {
    const ids = ctx.companyIds ?? [];
    if (ids.length === 0) return rows.map((r) => ({ ...r, action: "error" as const, errors: [{ key: "io.pr.no_rights" }] }));
    const [all, comps, regs, people, roles] = await Promise.all([
      db.select().from(projects).where(and(inArray(projects.companyId, ids), isNull(projects.archivedAt))),
      db.select({ id: companies.id, name: companies.name, shortName: companies.shortName, code: companies.code }).from(companies),
      db.select().from(regions).where(isNull(regions.archivedAt)),
      db.select({ id: users.id, fullName: users.fullName, email: users.email, phone: users.phone }).from(users).where(isNull(users.archivedAt)),
      db.select({ userId: userCompanyRoles.userId, companyId: userCompanyRoles.companyId }).from(userCompanyRoles).where(isNull(userCompanyRoles.archivedAt)),
    ]);
    const byName = new Map<string, typeof all>();
    for (const p of all) byName.set(low(p.name), [...(byName.get(low(p.name)) ?? []), p]);
    const compName = new Map(comps.map((c) => [c.id, c.shortName ?? c.name]));
    const regionName = new Map(regs.map((r) => [r.id, r.name]));
    const personName = new Map(people.map((u) => [u.id, u.fullName]));
    const hasRole = new Set(roles.map((r) => `${r.userId}:${r.companyId}`));
    const digits = (s: string | null) => (s ?? "").replace(/\D/g, "");

    const out: Planned[] = rows.map(({ line, values }) => {
      const r: Planned = { line, values, action: "error", errors: [] };
      const name = values.name?.trim() ?? "";
      let found = byName.get(low(name)) ?? [];
      if (values.company) {
        const c = comps.filter((x) => [x.name, x.shortName, x.code].some((n) => n && low(n) === low(values.company!)));
        if (c.length !== 1) return { ...r, errors: [{ key: "io.pr.no_company", params: { name: values.company } }] };
        found = found.filter((p) => p.companyId === c[0]!.id);
      }
      if (found.length === 0) return { ...r, errors: [{ key: "io.pr.not_found", params: { name } }] };
      if (found.length > 1) return { ...r, errors: [{ key: "io.pr.many", params: { name } }] };
      const p = found[0]!;

      const kind = values.kind ? KIND_WORDS[low(values.kind)] ?? PROJECT_KINDS.find((k) => k === low(values.kind!)) : undefined;
      if (values.kind && !kind) r.errors.push({ key: "io.pr.kind", params: { value: values.kind } });
      let headId: string | undefined;
      if (values.head) {
        const v = low(values.head), d = digits(values.head);
        const hits = people.filter((u) => low(u.fullName) === v || (u.email && low(u.email) === v) || (d.length >= 9 && digits(u.phone).endsWith(d.slice(-9))));
        if (hits.length === 0) r.errors.push({ key: "io.pr.no_person", params: { name: values.head } });
        else if (hits.length > 1) r.errors.push({ key: "io.pr.many_people", params: { name: values.head } });
        else if (!hasRole.has(`${hits[0]!.id}:${p.companyId}`)) r.errors.push({ key: "io.pr.head_company", params: { name: hits[0]!.fullName, company: compName.get(p.companyId) ?? "" } });
        else headId = hits[0]!.id;
      }
      let regionId: string | undefined;
      if (values.region) {
        const hit = regs.filter((x) => low(x.name) === low(values.region!) || low(x.code) === low(values.region!));
        if (hit.length !== 1) r.errors.push({ key: "io.pr.no_region", params: { name: values.region } });
        else regionId = hit[0]!.id;
      }
      if (r.errors.length) return r;

      const changes: Change[] = [];
      const set = (field: string, old: string | null, val: string | undefined, shown?: [string | null, string | null]) => {
        if (val !== undefined && val !== "" && val !== old) changes.push({ field, old: shown ? shown[0] : old, new: shown ? shown[1] : val });
      };
      set("kind", p.kind, kind, [p.kind ? KIND_NAMES[p.kind] : null, kind ? KIND_NAMES[kind] : null]);
      set("headUserId", p.headUserId, headId, [p.headUserId ? personName.get(p.headUserId) ?? null : null, headId ? personName.get(headId) ?? null : null]);
      set("managerName", p.managerName, values.manager?.trim());
      set("regionId", p.regionId, regionId, [p.regionId ? regionName.get(p.regionId) ?? null : null, regionId ? regionName.get(regionId) ?? null : null]);
      set("siteAddress", p.siteAddress, values.siteAddress?.trim());
      return {
        ...r, targetId: p.id, action: changes.length ? "update" : "unchanged", changes,
        values: { ...values, ...(kind ? { kindCode: kind } : {}), ...(headId ? { headUserId: headId } : {}), ...(regionId ? { regionId } : {}) },
      };
    });
    return markRepeats(out, (r) => [r.targetId ? `id:${r.targetId}` : null]);
  },

  async apply(tx, _actorId, r) {
    const v = r.values;
    const set: Partial<typeof projects.$inferInsert> = {};
    for (const c of r.changes ?? []) {
      if (c.field === "kind") set.kind = v.kindCode as (typeof PROJECT_KINDS)[number];
      if (c.field === "headUserId") set.headUserId = v.headUserId!;
      if (c.field === "managerName") set.managerName = v.manager!.trim();
      if (c.field === "regionId") set.regionId = v.regionId!;
      if (c.field === "siteAddress") set.siteAddress = v.siteAddress!.trim();
    }
    await tx.update(projects).set(set).where(eq(projects.id, r.targetId!));
  },
};
