import { eq, isNull } from "drizzle-orm";
import { partners } from "@/db/schema";
import { nameKey } from "../names";
import { findDuplicates } from "../partners";
import { type Change, type ImportSpec, type Planned, markRepeats, yesNo } from "./batch";

/**
 * Partners: matched by tax number first, then by name (spelling, script and legal form aside).
 * The same headings as the export, so an exported list can be edited and loaded back.
 */
export const PARTNER_FIELDS = [
  { key: "name", heading: "Номи", aliases: ["nomi", "наименование", "название", "name", "ҳамкор", "hamkor", "контрагент"], required: true },
  { key: "taxId", heading: "СТИР", aliases: ["stir", "инн", "inn", "tin", "солиқ рақами"] },
  { key: "customer", heading: "Мижоз", aliases: ["mijoz", "покупатель", "клиент", "customer"] },
  { key: "supplier", heading: "Таъминотчи", aliases: ["ta'minotchi", "поставщик", "supplier"] },
  { key: "phone", heading: "Телефон", aliases: ["telefon", "phone", "тел"] },
  { key: "address", heading: "Манзил", aliases: ["manzil", "адрес", "address"] },
  { key: "note", heading: "Изоҳ", aliases: ["izoh", "примечание", "комментарий", "note"] },
];

type P = typeof partners.$inferSelect;

export const partnerImport: ImportSpec = {
  kind: "partners",
  fields: PARTNER_FIELDS,

  async plan(db, rows) {
    const all = await db.select().from(partners).where(isNull(partners.mergedIntoId));
    const byTax = new Map<string, P[]>(), byName = new Map<string, P[]>();
    for (const p of all) {
      if (p.taxId) byTax.set(p.taxId, [...(byTax.get(p.taxId) ?? []), p]);
      if (!p.archivedAt) byName.set(nameKey(p.name), [...(byName.get(nameKey(p.name)) ?? []), p]);
    }
    const out: Planned[] = rows.map(({ line, values }) => {
      const r: Planned = { line, values, action: "error", errors: [] };
      const name = values.name?.trim() ?? "";
      const taxId = values.taxId?.replace(/\s/g, "") || null;
      const customer = yesNo(values.customer), supplier = yesNo(values.supplier);
      if (name.length < 2) r.errors.push({ key: "io.p.name" });
      if (taxId && !/^(\d{9}|\d{14})$/.test(taxId)) r.errors.push({ key: "error.partner_tax_id" });
      if (customer === null) r.errors.push({ key: "io.yes_no", params: { field: "Мижоз" } });
      if (supplier === null) r.errors.push({ key: "io.yes_no", params: { field: "Таъминотчи" } });
      if (r.errors.length) return r;

      let match: P | undefined;
      if (taxId) {
        const found = byTax.get(taxId) ?? [];
        const active = found.filter((p) => !p.archivedAt);
        if (active.length > 1) return { ...r, errors: [{ key: "io.p.many_tax", params: { taxId } }] };
        if (active.length === 0 && found.length > 0) return { ...r, errors: [{ key: "io.p.archived", params: { name: found[0]!.name } }] };
        match = active[0];
      }
      if (!match) {
        const found = byName.get(nameKey(name)) ?? [];
        if (found.length > 1) return { ...r, errors: [{ key: "io.p.many_name", params: { name } }] };
        // Same name with another tax number: maybe another firm, maybe a typo. A person decides.
        if (found[0] && taxId && found[0].taxId && found[0].taxId !== taxId) return { ...r, errors: [{ key: "io.p.other_tax", params: { name: found[0].name, taxId: found[0].taxId } }] };
        match = found[0];
      }
      if (!match) return { ...r, action: "create" };

      const changes: Change[] = [];
      const set = (field: string, old: string | null, val: string | null | undefined) => {
        if (val !== undefined && val !== null && val !== "" && val !== old) changes.push({ field, old, new: val });
      };
      // Found by tax number under a really different name: the file renames it. Quotes or "МЧЖ" alone do not.
      if (taxId && match.taxId === taxId && nameKey(name) !== nameKey(match.name)) set("name", match.name, name);
      set("taxId", match.taxId, taxId);
      if (customer !== undefined) set("isCustomer", String(match.isCustomer), String(customer));
      if (supplier !== undefined) set("isSupplier", String(match.isSupplier), String(supplier));
      set("phone", match.phone, values.phone);
      set("address", match.address, values.address);
      set("note", match.note, values.note);
      return { ...r, targetId: match.id, action: changes.length ? "update" : "unchanged", changes };
    });
    return markRepeats(out, (r) => [r.values.taxId ? `tax:${r.values.taxId.replace(/\s/g, "")}` : null, r.targetId ? `id:${r.targetId}` : null, `name:${nameKey(r.values.name ?? "")}`]);
  },

  async apply(tx, _actorId, r) {
    if (r.action === "create") {
      const v = r.values;
      const [p] = await tx.insert(partners).values({
        name: v.name!.trim(), taxId: v.taxId?.replace(/\s/g, "") || null,
        isCustomer: yesNo(v.customer) === true, isSupplier: yesNo(v.supplier) === true,
        phone: v.phone || null, address: v.address || null, note: v.note || null,
      }).returning({ id: partners.id });
      await findDuplicates(tx, p!.id);
      return;
    }
    const set: Record<string, string | boolean> = {};
    for (const c of r.changes ?? []) set[c.field] = c.field === "isCustomer" || c.field === "isSupplier" ? c.new === "true" : c.new!;
    await tx.update(partners).set(set).where(eq(partners.id, r.targetId!));
    await findDuplicates(tx, r.targetId!);
  },
};
