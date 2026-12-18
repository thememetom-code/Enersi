import { asc, isNull } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { Button, Card, Field, Flash, Input, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { companies, roles } from "@/db/schema";
import { MIN_PASSWORD_LENGTH } from "@/domain/auth/password";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createUserAction } from "../actions";
import { RoleGrid } from "../role-grid";

export default async function NewUserPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("users", "create");
  const { t } = c;
  const db = getDb();
  const [cs, rs] = await Promise.all([
    db.select().from(companies).where(isNull(companies.archivedAt)).orderBy(asc(companies.kind), asc(companies.name)),
    db.select().from(roles).where(isNull(roles.archivedAt)).orderBy(asc(roles.name)),
  ]);
  return (
    <Shell c={c} active="/users">
      <PageHeader title={t("users.new")} actions={<LinkButton href="/users">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card>
        <form action={createUserAction} className="flex flex-col gap-5">
          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            <Field label={t("users.full_name")}><Input name="fullName" required /></Field>
            <Field label={t("common.email")}><Input name="email" type="email" autoComplete="off" /></Field>
            <Field label={t("common.phone")} hint="+998 90 123 45 67"><Input name="phone" inputMode="tel" autoComplete="off" /></Field>
            <Field label={t("users.temp_password")} hint={t("users.temp_password_hint", { min: MIN_PASSWORD_LENGTH })}><Input name="password" type="text" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" /></Field>
          </div>
          <RoleGrid t={t} companies={cs} roles={rs} checked={new Set()} />
          <Button variant="primary" className="self-start">{t("common.save")}</Button>
        </form>
      </Card>
    </Shell>
  );
}
