import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Card, Empty, Flash, LinkButton, PageHeader, Select, TableWrap } from "@/components/ui";
import { ListToolbar, SortTh } from "@/components/list";
import { listCompanies } from "@/domain/companies";
import { formatDateTime } from "@/lib/format";
import { readList } from "@/lib/list";
import { getDb } from "@/db/client";
import { USER_LIST, listLegacyUsers, listPeople, listRoles } from "@/domain/users";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("users");
  const { t } = c;
  const sp = await searchParams;
  const ls = readList(sp, USER_LIST);
  const db = getDb();
  const [list, legacy, roleList, comps] = await Promise.all([listPeople(db, ls), listLegacyUsers(db), listRoles(db), listCompanies(db)]);
  const labels = { search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") };
  const now = new Date();
  return (
    <Shell c={c} active="/users">
      <PageHeader title={t("users.title")} subtitle={t("users.subtitle")}
        actions={<>
          <LinkButton href="/users/permissions">{t("users.permissions")}</LinkButton>
          {can(c.access, "users", "create") && <LinkButton variant="primary" href="/users/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("users.new")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, sp)} />
      <ListToolbar base="/users" state={ls} placeholder={t("users.search_hint")} exportBase="/users/export" labels={labels}
        filters={<>
          <Select name="role" defaultValue={ls.f.role ?? ""} aria-label={t("users.roles")} className="!w-48">
            <option value="">{t("users.roles")}: {t("common.all")}</option>
            {roleList.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </Select>
          <Select name="company" defaultValue={ls.f.company ?? ""} aria-label={t("projects.company")} className="!w-44">
            <option value="">{t("projects.company")}: {t("common.all")}</option>
            {comps.filter((x) => !x.archivedAt).map((x) => <option key={x.id} value={x.id}>{x.shortName ?? x.name}</option>)}
          </Select>
          <Select name="code" defaultValue={ls.f.code ?? ""} aria-label={t("totp.title")} className="!w-44">
            <option value="">{t("totp.title")}: {t("common.all")}</option><option value="on">{t("users.code_on")}</option><option value="off">{t("users.code_off")}</option>
          </Select>
          <Select name="status" defaultValue={ls.f.status ?? ""} aria-label={t("common.status")} className="!w-40">
            <option value="">{t("users.not_archived")}</option><option value="active">{t("common.active")}</option><option value="locked">{t("users.locked")}</option>
            <option value="archived">{t("common.archived")}</option><option value="all">{t("common.all")}</option>
          </Select>
        </>} />
      <Card flush>
        {list.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
        <TableWrap minWidth={960}>
          <thead><tr><SortTh base="/users" state={ls} col="name">{t("users.full_name")}</SortTh><SortTh base="/users" state={ls} col="login">{t("users.login")}</SortTh><th scope="col">{t("users.roles")}</th><th scope="col">{t("totp.title")}</th><SortTh base="/users" state={ls} col="lastSignIn">{t("users.last_sign_in")}</SortTh><th scope="col">{t("common.status")}</th></tr></thead>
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
                <td className="num text-ink-2 whitespace-nowrap">{u.lastSignIn ? formatDateTime(u.lastSignIn) : "—"}</td>
                <td>{u.archivedAt ? <Badge>{t("common.archived")}</Badge> : u.lockedUntil && u.lockedUntil > now ? <Badge tone="red">{t("users.locked")}</Badge> : <Badge tone="green">{t("common.active")}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        )}
        <p className="m-0 px-5 py-3 text-xs text-muted border-t border-line-soft">{t("common.total", { n: list.length })}</p>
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
