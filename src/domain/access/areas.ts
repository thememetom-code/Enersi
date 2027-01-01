/** Areas of the app. Rights are kept per role and area in core.permissions. */
export const AREAS = [
  "users", "companies", "partners", "catalog", "history", "imports", "settings",
  "reports", "cash", "official", "reconciliation", "purchasing", "warehouse", "projects", "production", "payroll", "investor_reports",
] as const;
export type Area = (typeof AREAS)[number];

export const ACTIONS = ["view", "create", "approve", "change_approved"] as const;
export type Action = (typeof ACTIONS)[number];

/** Areas where approving moves money: anyone who can approve here must use an authenticator code. */
export const MONEY_AREAS: readonly Area[] = ["cash", "purchasing", "payroll"];

/** Lists shared by the whole group; every other area's records belong to one company. */
export const SHARED_AREAS: readonly Area[] = ["users", "partners", "catalog", "history", "imports", "settings"];
