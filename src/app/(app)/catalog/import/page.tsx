import { Shell } from "@/components/shell";
import { ImportUpload } from "@/components/import-view";
import { Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { listBatches } from "@/domain/imports/batch";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { IMPORTS } from "@/server/imports";

export default async function CatalogImportPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog", "create");
  const { t } = c;
  const sp = await searchParams;
  const io = IMPORTS.items;
  const recent = await listBatches(getDb(), "items");
  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={t(io.title as never)} actions={<LinkButton href="/catalog">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, sp)} />
      <ImportUpload t={t} kind="items" base="/catalog" rules={io.rules} fields={io.spec.fields} recent={recent} />
    </Shell>
  );
}
