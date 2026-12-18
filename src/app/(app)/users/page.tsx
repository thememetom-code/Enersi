import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Card, Empty, Flash, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { listLegacyUsers, listUsers } from "@/domain/users";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("users");
  const { t } = c;
  const db = getDb();
  const [list, legacy] = await Promise.all([listUsers(db), listLegacyUsers(db)]);
  const now = new Date();
  return (
    <Shell c={c} active="/users">
      <PageHeader title={t("users.title")} subtitle={t("users.subtitle")}
        actions={<>
          <LinkButton href="/users/permissions">{t("users.permissions")}</LinkButton>
          {can(c.access, "users", "create") && <LinkButton variant="primary" href="/users/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("users.new")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card flush>
        <TableWrap minWidth={820}>
          <thead><tr><th scope="col">{t("users.full_name")}</th><th scope="col">{t("users.login")}</th><th scope="col">{t("users.roles")}</th><th scope="col">{t("totp.title")}</th><th scope="col">{t("common.status")}</th></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className={u.archivedAt ? "text-muted" : ""}>
                <th scope="row"><Link href={`/users/${u.id}`}>{u.fullName}</Link></th>
                <td className="num text-ink-2">{u.email ?? u.phone}</td>
                <td>
                  {u.grants.length === 0 ? <span className="text-muted">{t("users.no_roles")}</span> : (
                    <span className="flex flex-wrap gap-1.5">{u.grants.map((g) => <Badge key={`${g.companyId}${g.roleId}`} tone={g.roleCode === "owner" ? "amber" : "gray"}>{g.roleName} · {g.companyName}</Badge>)}</span>
                  )}
                </td>
                <td>{u.totpEnabledAt ? <Badge tone="green">{t("users.code_on")}</Badge> : <Badge>{t("users.code_off")}</Badge>}</td>
                <td>{u.archivedAt ? <Badge>{t("common.archived")}</Badge> : u.lockedUntil && u.lockedUntil > now ? <Badge tone="red">{t("users.locked")}</Badge> : <Badge tone="green">{t("common.active")}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
      <Card title={t("users.legacy")} flush>
        <p className="m-0 px-5 pb-3 text-sm text-ink-2">{t("users.legacy_hint")}</p>
        {legacy.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={480}>
            <thead><tr><th scope="col">{t("users.full_name")}</th><th scope="col">{t("users.login")}</th><th scope="col">{t("users.roles")}</th></tr></thead>
            <tbody>{legacy.map((u) => <tr key={u.id}><th scope="row">{u.name}</th><td className="text-ink-2">{u.login ?? "—"}</td><td className="text-ink-2">{u.role ?? "—"}</td></tr>)}</tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
