import { Shell } from "@/components/shell";
import { Button, Card, Field, Flash, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { getDb } from "@/db/client";
import { listCategories, listUnits } from "@/domain/catalog";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createItemAction } from "../actions";

export default async function NewItemPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog", "create");
  const { t } = c;
  const db = getDb();
  const [cats, units] = await Promise.all([listCategories(db), listUnits(db)]);
  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={t("catalog.new_item")} actions={<LinkButton href="/catalog">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card>
        <form action={createItemAction} className="flex flex-col gap-4">
          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            <Field label={t("common.name")}><Input name="name" required /></Field>
            <Field label={t("catalog.sku")}><Input name="sku" /></Field>
              <Field label={t("catalog.ikpu")} hint={t("catalog.ikpu_hint")}><Input name="ikpu" inputMode="numeric" className="num" /></Field>
            <Field label={t("catalog.category")}>
              <Select name="categoryId"><option value="">{t("catalog.no_category")}</option>{cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
            </Field>
            <Field label={t("catalog.base_unit")} hint={t("catalog.base_unit_fixed")}>
              <Select name="baseUnit" required defaultValue="kg">{units.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</Select>
            </Field>
          </div>
          <Button variant="primary" className="self-start">{t("common.save")}</Button>
        </form>
      </Card>
    </Shell>
  );
}
