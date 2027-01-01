import "server-only";
import type { ImportKind } from "@/db/schema";
import type { Area } from "@/domain/access/areas";
import type { ImportSpec } from "@/domain/imports/batch";
import { itemImport } from "@/domain/imports/items";
import { partnerImport } from "@/domain/imports/partners";
import { projectImport } from "@/domain/imports/projects";
import { type Access, can } from "@/domain/access/access";
import type { ImportCtx } from "@/domain/imports/batch";

/** Each import: its rules, the right it needs (the same as adding one by hand) and the page it belongs to. */
export const IMPORTS: Record<ImportKind, { spec: ImportSpec; area: Area; base: string; title: string; rules: string; examples: Record<string, string>[]; scoped?: boolean }> = {
  partners: {
    spec: partnerImport, area: "partners", base: "/partners", title: "io.partners_title", rules: "io.partners_rules",
    examples: [
      { name: "«Намуна Савдо» МЧЖ", taxId: "301234567", customer: "ҳа", supplier: "йўқ", phone: "+998 90 123 45 67", address: "Тошкент ш., Чилонзор т.", note: "" },
      { name: "Kabel Olami MCHJ", taxId: "", customer: "", supplier: "ҳа", phone: "", address: "", note: "" },
    ],
  },
  items: {
    spec: itemImport, area: "catalog", base: "/catalog", title: "io.items_title", rules: "io.items_rules",
    examples: [
      { name: "Кабель ВВГнг 3x2.5", sku: "K-325", category: "", unit: "м", ikpu: "" },
      { name: "Автомат 1P 16A", sku: "", category: "", unit: "дона", ikpu: "" },
    ],
  },
  projects: {
    spec: projectImport, area: "projects", base: "/projects", title: "io.projects_title", rules: "io.projects_rules", scoped: true,
    examples: [
      { name: "Зомин Сифат", company: "ENERSI", kind: "Монтаж", head: "Алишер Каримов", manager: "Бобур", region: "Жиззах вилояти", siteAddress: "Зомин т., 12-уй" },
    ],
  },
};

/** For imports whose rows belong to a company: the companies where this person has the right. */
export function importCtx(access: Access, kind: ImportKind): ImportCtx {
  const io = IMPORTS[kind];
  if (!io.scoped) return {};
  return { companyIds: access.companies.map((c) => c.companyId).filter((id) => can(access, io.area, "create", id)) };
}
