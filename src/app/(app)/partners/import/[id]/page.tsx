import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { ImportPreview } from "@/components/import-view";
import { Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { can } from "@/domain/access/access";
import { getBatch } from "@/domain/imports/batch";
import { isUuid } from "@/lib/list";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { IMPORTS } from "@/server/imports";

export default async function PartnersImportBatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners", "create");
  const { t } = c;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const batch = await getBatch(getDb(), id, "partners");
  if (!batch) notFound();
  const io = IMPORTS.partners;
  const flash = flashFrom(t as never, sp);
  return (
    <Shell c={c} active="/partners">
      <PageHeader title={t("io.preview_title", { file: batch.fileName })}
        actions={<><LinkButton href="/partners/import">{t("list.import")}</LinkButton><LinkButton href="/partners">{t("common.back")}</LinkButton></>} />
      {flash.error && <Flash error={flash.error} />}
      <ImportPreview t={t} kind="partners" fields={io.spec.fields} batch={batch} canApply={can(c.access, "partners", "create")} />
    </Shell>
  );
}
