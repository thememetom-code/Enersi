import { sql } from "drizzle-orm";
import { boolean, check, index, integer, numeric, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { MONEY, core, id, stamps } from "./common";
import { companies } from "./org";

/** One login per real person. Email or phone, password, optional authenticator code. */
export const users = core.table(
  "users",
  {
    id: id(),
    fullName: text("full_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    totpSecret: text("totp_secret"),
    totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
    /** Last authenticator time step accepted, so one code can't be used twice. */
    totpLastStep: integer("totp_last_step"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    locale: text("locale", { enum: ["cyrl", "latn"] }).notNull().default("cyrl"),
    theme: text("theme", { enum: ["navy", "green", "graphite", "violet"] }).notNull().default("navy"),
    ...stamps,
  },
  (t) => [
    check("users_login_ck", sql`${t.email} is not null or ${t.phone} is not null`),
    check("users_email_ck", sql`${t.email} is null or (${t.email} = lower(${t.email}) and ${t.email} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')`),
    check("users_phone_ck", sql`${t.phone} is null or ${t.phone} ~ '^\\+[0-9]{9,15}$'`),
    check("users_locale_ck", sql`${t.locale} in ('cyrl','latn')`),
    check("users_theme_ck", sql`${t.theme} in ('navy','green','graphite','violet')`),
    uniqueIndex("users_email_ux").on(t.email),
    uniqueIndex("users_phone_ux").on(t.phone),
  ],
);

/** Old app's users, copied only so history can show who did what. They cannot sign in. */
export const legacyUsers = core.table("legacy_users", {
  id: id(),
  legacyId: text("legacy_id").notNull().unique(),
  name: text("name").notNull(),
  login: text("login"),
  role: text("role"),
  ...stamps,
});

export const sessions = core.table(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    /** full: signed in. totp: password OK, code still needed. totp_setup: must set up the authenticator first. */
    stage: text("stage", { enum: ["full", "totp", "totp_setup"] }).notNull().default("full"),
    userId: uuid("user_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("sessions_user_ix").on(t.userId),
    check("sessions_stage_ck", sql`${t.stage} in ('full','totp','totp_setup')`),
  ],
);

/** Every sign-in attempt, good or bad. */
export const signInEvents = core.table(
  "sign_in_events",
  {
    id: id(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    userId: uuid("user_id").references(() => users.id),
    identifier: text("identifier").notNull(),
    success: boolean("success").notNull(),
    reason: text("reason").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sign_in_events_at_ix").on(t.at)],
);

export const roles = core.table("roles", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  isSystem: boolean("is_system").notNull().default(true),
  ...stamps,
});

/** Rights of a role in one area. Kept as data the owner can edit, not in code. */
export const permissions = core.table(
  "permissions",
  {
    id: id(),
    roleId: uuid("role_id").notNull().references(() => roles.id),
    area: text("area").notNull(),
    canView: boolean("can_view").notNull().default(false),
    canCreate: boolean("can_create").notNull().default(false),
    canApprove: boolean("can_approve").notNull().default(false),
    canChangeApproved: boolean("can_change_approved").notNull().default(false),
    ...stamps,
  },
  (t) => [
    uniqueIndex("permissions_role_area_ux").on(t.roleId, t.area),
    check("permissions_implies_view_ck", sql`${t.canView} or not (${t.canCreate} or ${t.canApprove} or ${t.canChangeApproved})`),
  ],
);

/** A person's role in one company. */
export const userCompanyRoles = core.table(
  "user_company_roles",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    roleId: uuid("role_id").notNull().references(() => roles.id),
    ...stamps,
  },
  (t) => [
    uniqueIndex("user_company_roles_active_ux").on(t.userId, t.companyId, t.roleId).where(sql`${t.archivedAt} is null`),
  ],
);

/** Maker and checker: actions above an amount need a second person. Amounts are set from stage 3 (cash) on. */
export const approvalRules = core.table(
  "approval_rules",
  {
    id: id(),
    area: text("area").notNull(),
    action: text("action").notNull(),
    companyId: uuid("company_id").references(() => companies.id),
    minAmount: numeric("min_amount", MONEY),
    checkerRoleId: uuid("checker_role_id").references(() => roles.id),
    ...stamps,
  },
  (t) => [check("approval_rules_amount_ck", sql`${t.minAmount} is null or ${t.minAmount} >= 0`)],
);
