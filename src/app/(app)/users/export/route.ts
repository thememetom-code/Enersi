import { getDb } from "@/db/client";
import { USER_LIST, listPeople } from "@/domain/users";
import { formatDateTime } from "@/lib/format";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** The people list as filtered on screen: names, logins, roles and status. Never passwords or codes. */
export async function GET(req: Request) {
  const c = await exportUser("users");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, USER_LIST);
  const rows = await listPeople(getDb(), ls);
  const now = new Date();
  return exportResponse(c.user.id, {
    page: "users", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "users", sheet: t("users.title"), rows,
    columns: [
      { heading: t("users.full_name"), value: (u) => u.fullName, width: 28 },
      { heading: t("common.email"), value: (u) => u.email, width: 28 },
      { heading: t("common.phone"), value: (u) => u.phone, width: 16 },
      { heading: t("users.roles"), value: (u) => u.grants.map((g) => `${g.roleName} · ${g.companyName}`).join("; "), width: 48 },
      { heading: t("totp.title"), value: (u) => (u.totpEnabledAt ? t("users.code_on") : t("users.code_off")), width: 14 },
      { heading: t("users.last_sign_in"), value: (u) => (u.lastSignIn ? formatDateTime(u.lastSignIn) : null), width: 18 },
      { heading: t("common.status"), value: (u) => (u.archivedAt ? t("common.archived") : u.lockedUntil && u.lockedUntil > now ? t("users.locked") : t("common.active")), width: 12 },
      { heading: t("list.created"), value: (u) => u.createdAt.toISOString().slice(0, 10), kind: "date", width: 14 },
    ],
  });
}
