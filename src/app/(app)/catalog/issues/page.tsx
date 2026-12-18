import Link from "next/link";
import { Shell } from "@/components/shell";
import { Button, Card, Empty, Flash, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { listUnitIssues } from "@/domain/catalog";
import { can } from "@/domain/access/access";
import { formatDateTime } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { resolveIssueAction } from "../actions";
import { IssueEvidence } from "../issue-evidence";

export default async function IssuesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog");
  const { t } = c;
  const list = await listUnitIssues(getDb());
  const editable = can(c.access, "catalog", "create");
  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={t("catalog.issues")} subtitle={t("catalog.issues_hint")} actions={<LinkButton href="/catalog">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card flush>
        {list.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={720}>
            <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("catalog.evidence")}</th><th scope="col">{t("common.date")}</th><th scope="col"><span className="sr-only">{t("catalog.resolve")}</span></th></tr></thead>
            <tbody>
              {list.map(({ issue, itemName }) => (
                <tr key={issue.id}>
                  <th scope="row"><Link href={`/catalog/${issue.itemId}`}>{itemName}</Link><div className="text-xs text-muted font-normal">{t(`catalog.issue.${issue.kind}` as never)}</div></th>
                  <td><IssueEvidence t={t} evidence={issue.evidence} /></td>
                  <td className="num text-ink-2">{formatDateTime(issue.createdAt)}</td>
                  <td className="text-right">{editable && <form action={resolveIssueAction}><input type="hidden" name="id" value={issue.id} /><Button className="h-9">{t("catalog.resolve")}</Button></form>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
