import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { getPartner } from "@/domain/partners";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { archivePartnerAction, updatePartnerAction } from "../actions";
import { PartnerForm } from "../form";

export default async function PartnerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners");
  const { t } = c;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const p = await getPartner(db, id);
  if (!p) notFound();
  const merged = p.mergedIntoId ? await getPartner(db, p.mergedIntoId) : null;
  const editable = can(c.access, "partners", "create") && !p.archivedAt;
  return (
    <Shell c={c} active="/partners">
      <PageHeader title={p.name}
        subtitle={<span className="flex flex-wrap gap-2">{p.archivedAt && <Badge>{t("common.archived")}</Badge>}{merged && <Link href={`/partners/${merged.id}`}>{t("partners.merged_into", { name: merged.name })}</Link>}{p.legacyId && <Badge tone="gray">ID {p.legacyId}</Badge>}</span>}
        actions={<><LinkButton href="/partners">{t("common.back")}</LinkButton><LinkButton variant="ghost" href={`/history?table=partners&record=${p.id}`}>{t("common.history")}</LinkButton></>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card><PartnerForm t={t} action={updatePartnerAction} p={p} disabled={!editable} /></Card>
      {can(c.access, "partners", "create") && !p.mergedIntoId && (
        <form action={archivePartnerAction}>
          <input type="hidden" name="id" value={p.id} /><input type="hidden" name="archived" value={p.archivedAt ? "0" : "1"} />
          <Button variant={p.archivedAt ? "secondary" : "danger"}>{t(p.archivedAt ? "common.restore" : "common.archive")}</Button>
        </form>
      )}
    </Shell>
  );
}
