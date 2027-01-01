import { eq, isNull } from "drizzle-orm";
import { categories, items, units } from "@/db/schema";
import { nameKey } from "../names";
import { type Change, type ImportSpec, type Planned, markRepeats } from "./batch";

/**
 * Catalog items: matched by code (SKU) first, then by name. The category must already exist (by name) and the
 * unit is given by its code or name. An item's base unit never changes, so a different one is an error.
 */
export const ITEM_FIELDS = [
  { key: "name", heading: "Номи", aliases: ["nomi", "наименование", "название", "name", "товар", "маҳсулот"], required: true },
  { key: "sku", heading: "Код", aliases: ["kod", "артикул", "sku", "code"] },
  { key: "category", heading: "Тоифа", aliases: ["toifa", "категория", "category", "группа"] },
  { key: "unit", heading: "Ўлчов бирлиги", aliases: ["o'lchov birligi", "ед изм", "единица измерения", "unit", "бирлик"] },
  { key: "ikpu", heading: "ИКПУ", aliases: ["ikpu", "mxik", "мхик"] },
];

type I = typeof items.$inferSelect;
const low = (s: string) => s.trim().toLowerCase();

export const itemImport: ImportSpec = {
  kind: "items",
  fields: ITEM_FIELDS,

  async plan(db, rows) {
    const [all, cats, us] = await Promise.all([
      db.select().from(items).where(isNull(items.archivedAt)),
      db.select().from(categories).where(isNull(categories.archivedAt)),
      db.select().from(units),
    ]);
    const bySku = new Map<string, I[]>(), byName = new Map<string, I[]>();
    for (const i of all) {
      if (i.sku) bySku.set(low(i.sku), [...(bySku.get(low(i.sku)) ?? []), i]);
      byName.set(nameKey(i.name), [...(byName.get(nameKey(i.name)) ?? []), i]);
    }
    const catByName = new Map<string, (typeof cats)[number][]>();
    for (const c of cats) catByName.set(low(c.name), [...(catByName.get(low(c.name)) ?? []), c]);
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    const unitOf = (v: string) => us.find((u) => low(u.code) === low(v) || low(u.name) === low(v));

    const out: Planned[] = rows.map(({ line, values }) => {
      const r: Planned = { line, values, action: "error", errors: [] };
      const name = values.name?.trim() ?? "";
      const sku = values.sku?.trim() || null;
      const ikpu = values.ikpu?.replace(/\s/g, "") || null;
      if (name.length < 2) r.errors.push({ key: "io.i.name" });
      if (ikpu && !/^\d{17}$/.test(ikpu)) r.errors.push({ key: "error.ikpu" });
      let categoryId: string | null | undefined;
      if (values.category) {
        const found = catByName.get(low(values.category)) ?? [];
        if (found.length === 0) r.errors.push({ key: "io.i.no_category", params: { name: values.category } });
        else if (found.length > 1) r.errors.push({ key: "io.i.many_category", params: { name: values.category } });
        else categoryId = found[0]!.id;
      }
      const unit = values.unit ? unitOf(values.unit) : undefined;
      if (values.unit && !unit) r.errors.push({ key: "io.i.no_unit", params: { unit: values.unit } });
      if (r.errors.length) return r;

      let match: I | undefined;
      if (sku) {
        const found = bySku.get(low(sku)) ?? [];
        if (found.length > 1) return { ...r, errors: [{ key: "io.i.many_sku", params: { sku } }] };
        match = found[0];
      }
      if (!match) {
        const found = byName.get(nameKey(name)) ?? [];
        if (found.length > 1) return { ...r, errors: [{ key: "io.i.many_name", params: { name } }] };
        if (found[0]?.sku && sku && low(found[0].sku) !== low(sku)) return { ...r, errors: [{ key: "io.i.other_sku", params: { name: found[0].name, sku: found[0].sku } }] };
        match = found[0];
      }
      if (!match) {
        if (!unit) return { ...r, errors: [{ key: "io.i.needs_unit" }] };
        return { ...r, action: "create", values: { ...values, unit: unit.code, ...(categoryId ? { categoryId } : {}) } };
      }
      if (unit && unit.code !== match.baseUnit) return { ...r, errors: [{ key: "io.i.unit_fixed", params: { unit: match.baseUnit } }] };

      const changes: Change[] = [];
      const set = (field: string, old: string | null, val: string | null | undefined, shown?: [string | null, string | null]) => {
        if (val !== undefined && val !== null && val !== "" && val !== old) changes.push({ field, old: shown ? shown[0] : old, new: shown ? shown[1] : val });
      };
      if (sku && match.sku && low(match.sku) === low(sku)) set("name", match.name, name);
      set("sku", match.sku, sku);
      set("categoryId", match.categoryId, categoryId, [match.categoryId ? catName.get(match.categoryId) ?? null : null, categoryId ? catName.get(categoryId) ?? null : null]);
      set("ikpu", match.ikpu, ikpu);
      return { ...r, values: { ...values, ...(categoryId ? { categoryId } : {}) }, targetId: match.id, action: changes.length ? "update" : "unchanged", changes };
    });
    return markRepeats(out, (r) => [r.values.sku ? `sku:${low(r.values.sku)}` : null, r.targetId ? `id:${r.targetId}` : null, `name:${nameKey(r.values.name ?? "")}`]);
  },

  async apply(tx, _actorId, r) {
    const v = r.values;
    if (r.action === "create") {
      await tx.insert(items).values({
        name: v.name!.trim(), sku: v.sku?.trim() || null, categoryId: v.categoryId ?? null, baseUnit: v.unit!, ikpu: v.ikpu?.replace(/\s/g, "") || null,
      });
      return;
    }
    const set: Partial<typeof items.$inferInsert> = {};
    for (const c of r.changes ?? []) {
      if (c.field === "name") set.name = v.name!.trim();
      if (c.field === "sku") set.sku = v.sku!.trim();
      if (c.field === "categoryId") set.categoryId = v.categoryId!;
      if (c.field === "ikpu") set.ikpu = v.ikpu!.replace(/\s/g, "");
    }
    await tx.update(items).set(set).where(eq(items.id, r.targetId!));
  },
};
