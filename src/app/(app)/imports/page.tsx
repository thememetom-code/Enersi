import Link from "next/link";
import { desc } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { Badge, Card, Empty, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { importRuns } from "@/db/schema";
import { formatDateTime } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { readList } from "@/lib/list";
import { FINDING_LIST, RunReport, STATUS_TONE } from "./report";

export default async function ImportsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("imports");
  const { t } = c;
  const runs = await getDb().select().from(importRuns).orderBy(desc(importRuns.startedAt)).limit(30);
  const latest = runs[0];
  return (
    <Shell c={c} active="/imports">
      <PageHeader title={t("imports.title")} subtitle={t("imports.subtitle")} />
      {latest ? <RunReport t={t} run={latest} base="/imports" state={readList(await searchParams, FINDING_LIST)} /> : <Card><Empty>{t("imports.none")}</Empty></Card>}
      {runs.length > 0 && (
        <Card title={t("imports.runs")} flush>
          <TableWrap minWidth={640}>
            <thead><tr><th scope="col">{t("imports.started")}</th><th scope="col">{t("common.status")}</th><th scope="col">{t("imports.duration")}</th><th scope="col">{t("imports.file")}</th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <th scope="row"><Link href={`/imports/${r.id}`} className="num">{formatDateTime(r.startedAt)}</Link></th>
                  <td><Badge tone={STATUS_TONE[r.status]}>{t(`imports.status.${r.status}` as never)}</Badge></td>
                  <td className="num text-ink-2">{r.finishedAt ? `${Math.max(1, Math.round((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000))} s` : "—"}</td>
                  <td className="num text-ink-2">{r.sourceBytes ? `${(r.sourceBytes / 1024 / 1024).toFixed(2)} MB` : "—"} {r.sourceSha256 && <span className="text-xs text-muted">{r.sourceSha256.slice(0, 10)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      )}
    </Shell>
  );
}
