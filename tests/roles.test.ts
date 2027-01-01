import { describe, expect, it } from "vitest";
import { AREAS } from "@/domain/access/areas";
import { can, loadAccess, requiresTotp, visibleCompanyIds } from "@/domain/access/access";
import { navFor } from "@/domain/access/nav";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();

/** Pages each role should see, given a role in Metal Flow only. */
const EXPECTED: Record<string, string[]> = {
  owner: ["/companies", "/partners", "/projects", "/catalog", "/cash", "/reconciliation", "/lists", "/users", "/history", "/imports"],
  accountant: ["/companies", "/partners", "/projects", "/catalog", "/cash", "/reconciliation", "/lists", "/history", "/imports"],
  cashier: ["/partners", "/cash", "/reconciliation", "/lists"],
  warehouse: ["/catalog"],
  purchaser: ["/partners", "/catalog"],
  production_manager: ["/projects", "/catalog"],
  workshop_head: ["/catalog"],
  project_manager: ["/partners", "/projects", "/catalog", "/reconciliation"],
  timekeeper: [],
  material_accountant: ["/catalog"],
  foreman: ["/projects"],
  hr: [],
  investor: [],
  brigade_leader: ["/projects"],
  director: ["/companies", "/partners", "/projects", "/catalog", "/cash", "/reconciliation", "/lists"],
  staff: [],
};

describe.each(Object.entries(EXPECTED))("role %s, in Metal Flow only", (role, pages) => {
  it("sees only Metal Flow and only its pages", async () => {
    const u = await makeUser(db, [{ company: "metal-flow", role }]);
    const access = await loadAccess(db, u.id);
    const metal = await companyId(db, "metal-flow");
    const enersi = await companyId(db, "enersi");
    const owner = await companyId(db, "owner");

    expect(access.companies.map((c) => c.companyId)).toEqual([metal]);
    expect(navFor(access).map((n) => n.href)).toEqual(pages);
    for (const area of AREAS) {
      expect(can(access, area, "view", enersi), `${role} must not see ${area} in Enersi`).toBe(false);
      expect(can(access, area, "view", owner), `${role} must not see ${area} in the owner's books`).toBe(false);
      expect(visibleCompanyIds(access, area).every((id) => id === metal)).toBe(true);
    }
    expect(requiresTotp(access)).toBe(["owner", "accountant", "hr"].includes(role));
  });
});

describe("roles in several companies", () => {
  it("a cashier at Metal Flow sees nothing of Enersi until given a role there", async () => {
    const u = await makeUser(db, [{ company: "metal-flow", role: "cashier" }]);
    const enersi = await companyId(db, "enersi");
    expect(can(await loadAccess(db, u.id), "cash", "view", enersi)).toBe(false);
    const both = await makeUser(db, [{ company: "metal-flow", role: "cashier" }, { company: "enersi", role: "cashier" }]);
    expect(can(await loadAccess(db, both.id), "cash", "view", enersi)).toBe(true);
  });

  it("an investor sees investor reports only", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "investor" }]);
    const a = await loadAccess(db, u.id);
    expect(AREAS.filter((area) => can(a, area, "view"))).toEqual(["investor_reports"]);
  });
});
