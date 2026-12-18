import { asc, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Checkbox, Field, Flash, Input, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { companies, roles } from "@/db/schema";
import { loadAccess, requiresTotp } from "@/domain/access/access";
import { can } from "@/domain/access/access";
import { MIN_PASSWORD_LENGTH } from "@/domain/auth/password";
import { getUser, listUsers, recentSignIns } from "@/domain/users";
import { formatDateTime } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { archiveUserAction, resetPasswordAction, updateUserAction } from "../actions";
import { RoleGrid } from "../role-grid";

export default async function UserPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("users");
  const { t } = c;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const u = await getUser(db, id);
  if (!u) notFound();
  const [cs, rs, all, events, access] = await Promise.all([
    db.select().from(companies).where(isNull(companies.archivedAt)).orderBy(asc(companies.kind), asc(companies.name)),
    db.select().from(roles).where(isNull(roles.archivedAt)).orderBy(asc(roles.name)),
    listUsers(db), recentSignIns(db, id), loadAccess(db, id),
  ]);
  const grants = all.find((x) => x.id === id)?.grants ?? [];
  const editable = can(c.access, "users", "create");
  return (
    <Shell c={c} active="/users">
      <PageHeader title={u.fullName}
        subtitle={<span className="flex flex-wrap gap-2">
          {u.archivedAt && <Badge>{t("common.archived")}</Badge>}
          {u.lockedUntil && u.lockedUntil > new Date() && <Badge tone="red">{t("users.locked")}</Badge>}
          {requiresTotp(access) && <Badge tone="amber">{t("users.code_needed")}</Badge>}
          {u.totpEnabledAt ? <Badge tone="green">{t("users.code_on")}</Badge> : <Badge>{t("users.code_off")}</Badge>}
        </span>}
        actions={<><LinkButton href="/users">{t("common.back")}</LinkButton><LinkButton variant="ghost" href={`/history?table=users&record=${u.id}`}>{t("common.history")}</LinkButton></>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card>
        <form action={updateUserAction} className="flex flex-col gap-5">
          <input type="hidden" name="id" value={u.id} />
          <fieldset disabled={!editable} className="contents">
            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
              <Field label={t("users.full_name")}><Input name="fullName" defaultValue={u.fullName} required /></Field>
              <Field label={t("common.email")}><Input name="email" type="email" defaultValue={u.email ?? ""} /></Field>
              <Field label={t("common.phone")}><Input name="phone" inputMode="tel" defaultValue={u.phone ?? ""} /></Field>
            </div>
            <RoleGrid t={t} companies={cs} roles={rs} checked={new Set(grants.map((g) => `${g.companyId}:${g.roleId}`))} />
            {editable && <Button variant="primary" className="self-start">{t("common.save")}</Button>}
          </fieldset>
        </form>
      </Card>
      {editable && (
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
          <Card title={t("users.reset_password")}>
            <form action={resetPasswordAction} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={u.id} />
              <Field label={t("users.temp_password")} hint={t("users.temp_password_hint", { min: MIN_PASSWORD_LENGTH })}><Input name="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" /></Field>
              <Checkbox name="resetTotp" label={t("users.reset_totp")} />
              <Button className="self-start">{t("common.save")}</Button>
            </form>
          </Card>
          {u.id !== c.user.id && (
            <Card title={t(u.archivedAt ? "common.restore" : "common.archive")}>
              <form action={archiveUserAction}>
                <input type="hidden" name="id" value={u.id} /><input type="hidden" name="archived" value={u.archivedAt ? "0" : "1"} />
                <Button variant={u.archivedAt ? "secondary" : "danger"}>{t(u.archivedAt ? "common.restore" : "common.archive")}</Button>
              </form>
            </Card>
          )}
        </div>
      )}
      <Card title={t("users.sign_ins")} flush>
        <TableWrap minWidth={560}>
          <thead><tr><th scope="col">{t("history.when")}</th><th scope="col">{t("common.status")}</th><th scope="col">IP</th></tr></thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td className="num">{formatDateTime(e.at)}</td>
                <td><Badge tone={e.success ? "green" : "red"}>{e.reason}</Badge></td>
                <td className="num text-ink-2">{e.ip ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
    </Shell>
  );
}
