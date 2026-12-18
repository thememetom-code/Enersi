import { Shell } from "@/components/shell";
import { Card, Flash, LinkButton, PageHeader } from "@/components/ui";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createPartnerAction } from "../actions";
import { PartnerForm } from "../form";

export default async function NewPartnerPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners", "create");
  const { t } = c;
  return (
    <Shell c={c} active="/partners">
      <PageHeader title={t("partners.new")} actions={<LinkButton href="/partners">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card><PartnerForm t={t} action={createPartnerAction} /></Card>
    </Shell>
  );
}
