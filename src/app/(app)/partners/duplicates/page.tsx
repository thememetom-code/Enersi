import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { listDuplicates } from "@/domain/partners";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { decideDuplicateAction } from "../actions";
import type { partners } from "@/db/schema";

export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners");
  const { t } = c;
  const list = await listDuplicates(getDb());
  const editable = can(c.access, "partners", "create");
  const side = (p: typeof partners.$inferSelect, pairId: string) => (
    <div className="flex-1 min-w-[240px] flex flex-col gap-1.5 p-4 rounded-xl border border-line-soft">
      <Link href={`/partners/${p.id}`} className="font-semibold">{p.name}</Link>
      <span className="text-xs text-muted num">{t("common.tax_id")}: {p.taxId ?? "—"} · {p.phone ?? "—"}</span>
      <span className="flex gap-1.5">{p.isCustomer && <Badge tone="green">{t("partners.customer")}</Badge>}{p.isSupplier && <Badge tone="blue">{t("partners.supplier")}</Badge>}</span>
      {editable && (
        <form action={decideDuplicateAction} className="mt-1">
          <input type="hidden" name="id" value={pairId} /><input type="hidden" name="keepId" value={p.id} />
          <Button className="h-9">{t("partners.keep_this")}</Button>
        </form>
      )}
    </div>
  );
  return (
    <Shell c={c} active="/partners">
      <PageHeader title={t("partners.duplicates")} subtitle={t("partners.duplicates_hint")} actions={<LinkButton href="/partners">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      {list.length === 0 ? <Card><Empty>{t("common.empty")}</Empty></Card> : list.map((d) => (
        <Card key={d.id} title={<Badge tone="amber">{t(d.reason === "same_tax_id" ? "partners.same_tax_id" : "partners.same_name")}</Badge>}
          actions={editable && (
            <form action={decideDuplicateAction}><input type="hidden" name="id" value={d.id} /><Button variant="ghost" className="h-9">{t("partners.not_duplicate")}</Button></form>
          )}>
          <div className="flex flex-wrap gap-3">{side(d.a, d.id)}{side(d.b, d.id)}</div>
        </Card>
      ))}
    </Shell>
  );
}
