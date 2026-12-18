import { Button, Checkbox, Field, Input, Textarea } from "@/components/ui";
import type { T } from "@/lib/i18n";
import type { partners } from "@/db/schema";

export function PartnerForm({ t, action, p, disabled }: { t: T; action: (f: FormData) => Promise<void>; p?: typeof partners.$inferSelect; disabled?: boolean }) {
  return (
    <form action={action} className="flex flex-col gap-4">
      {p && <input type="hidden" name="id" value={p.id} />}
      <fieldset disabled={disabled} className="contents">
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
          <Field label={t("common.name")}><Input name="name" defaultValue={p?.name} required /></Field>
          <Field label={t("common.tax_id")}><Input name="taxId" defaultValue={p?.taxId ?? ""} inputMode="numeric" className="num" /></Field>
          <Field label={t("common.phone")}><Input name="phone" defaultValue={p?.phone ?? ""} inputMode="tel" /></Field>
        </div>
        <Field label={t("common.address")}><Input name="address" defaultValue={p?.address ?? ""} /></Field>
        <div className="flex flex-wrap gap-6">
          <Checkbox name="isCustomer" label={t("partners.customer")} defaultChecked={p?.isCustomer} />
          <Checkbox name="isSupplier" label={t("partners.supplier")} defaultChecked={p?.isSupplier} />
        </div>
        <Field label={t("common.note")}><Textarea name="note" defaultValue={p?.note ?? ""} rows={2} /></Field>
        {!disabled && <Button variant="primary" className="self-start">{t("common.save")}</Button>}
      </fieldset>
    </form>
  );
}
