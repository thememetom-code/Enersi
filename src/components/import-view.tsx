import Link from "next/link";
import { applyImportAction, discardImportAction, uploadImportAction } from "@/app/(app)/imports/actions";
import { Badge, Button, Card, Empty, Field, TableWrap } from "@/components/ui";
import type { ImportKind } from "@/db/schema";
import type { Field as ImportField, Planned } from "@/domain/imports/batch";
import { formatDateTime } from "@/lib/format";
import type { T } from "@/lib/i18n";

const tt = (t: T, key: string, params?: Record<string, string | number>) => t(key as never, params);

/** The upload page: what the file should hold, a template, the file field and the recent imports. */
export function ImportUpload({ t, kind, base, rules, fields, recent }: {
  t: T; kind: ImportKind; base: string; rules: string; fields: ImportField[];
  recent: { id: string; fileName: string; status: string; createdAt: Date; by: string | null; result: unknown }[];
}) {
  return (
    <div className="flex flex-wrap gap-4 items-start">
      <Card className="flex-[2_1_480px]">
        <div className="flex flex-col gap-4 text-sm">
          <p className="m-0 text-ink-2">{t("io.subtitle")}</p>
          <p className="m-0 text-ink-2">{tt(t, rules)}</p>
          <div>
            <p className="m-0 mb-1.5 font-semibold">{t("io.columns")}</p>
            <ul className="m-0 pl-5 flex flex-col gap-0.5">
              {fields.map((f) => <li key={f.key}><b>{f.heading}</b>{f.required && <span className="text-muted"> ({t("io.required")})</span>}{f.aliases.length > 0 && <span className="text-muted"> — {f.aliases.slice(0, 3).join(", ")}</span>}</li>)}
            </ul>
          </div>
          <p className="m-0 text-muted">{t("io.round_trip")}</p>
          <div><a href={`${base}/import/template`} download className="font-semibold">{t("io.template")}</a></div>
          <form action={uploadImportAction} className="flex flex-wrap gap-3 items-end">
            <input type="hidden" name="kind" value={kind} />
            <Field label={t("io.file")} className="flex-1 min-w-64">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="text-sm" />
            </Field>
            <Button variant="primary">{t("io.check")}</Button>
          </form>
        </div>
      </Card>
      <Card title={t("io.recent")} flush className="flex-[1_1_320px]">
        {recent.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <ul className="m-0 p-0 list-none text-sm divide-y divide-line-soft">
            {recent.map((b) => (
              <li key={b.id} className="px-5 py-2.5 flex flex-col gap-0.5">
                <span className="flex justify-between gap-2"><Link href={`${base}/import/${b.id}`} className="truncate">{b.fileName}</Link><StatusBadge t={t} status={b.status} /></span>
                <span className="text-xs text-muted">{formatDateTime(b.createdAt)} · {b.by ?? "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function StatusBadge({ t, status }: { t: T; status: string }) {
  return <Badge tone={status === "applied" ? "green" : status === "discarded" ? "gray" : "amber"}>{tt(t, `io.st.${status}`)}</Badge>;
}

const TONE = { create: "green", update: "blue", unchanged: "gray", error: "red" } as const;

/** The preview of one uploaded file: per row, what will happen and why; then apply or discard. */
export function ImportPreview({ t, kind, fields, batch, canApply }: {
  t: T; kind: ImportKind; fields: ImportField[]; canApply: boolean;
  batch: { id: string; fileName: string; status: string; rows: Planned[]; counts: Record<Planned["action"], number>; result: { created: number; updated: number; unchanged: number; skipped: number } | null; by: string | null; createdAt: Date };
}) {
  const toApply = batch.counts.create + batch.counts.update;
  const order = { error: 0, create: 1, update: 2, unchanged: 3 };
  const rows = [...batch.rows].sort((a, b) => order[a.action] - order[b.action] || a.line - b.line);
  return (
    <>
      <Card>
        <div className="flex flex-wrap gap-4 items-center justify-between text-sm">
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-2"><StatusBadge t={t} status={batch.status} /><span className="text-muted">{formatDateTime(batch.createdAt)} · {batch.by ?? "—"}</span></span>
            {batch.status === "applied" && batch.result ? <b>{t("io.applied", batch.result)}</b>
              : batch.status === "discarded" ? <b>{t("io.discarded")}</b>
              : <b>{t("io.counts", batch.counts)}</b>}
            {batch.status === "preview" && batch.counts.error > 0 && <span className="text-bad">{t("io.errors_skipped")}</span>}
          </div>
          {batch.status === "preview" && canApply && (
            <div className="flex gap-2">
              <form action={discardImportAction}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={batch.id} /><Button>{t("io.discard")}</Button></form>
              {toApply > 0
                ? <form action={applyImportAction}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={batch.id} /><Button variant="primary">{t("io.apply", { n: toApply })}</Button></form>
                : <span className="text-muted self-center">{t("io.nothing_to_apply")}</span>}
            </div>
          )}
        </div>
      </Card>
      <Card flush>
        <TableWrap minWidth={900}>
          <thead><tr><th scope="col" className="w-16">{t("io.line")}</th><th scope="col" className="w-32">{t("io.what")}</th><th scope="col">{t("io.row")}</th><th scope="col">{t("common.note")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.line}>
                <td className="num text-muted">{r.line}</td>
                <td><Badge tone={TONE[r.action]}>{tt(t, `io.a.${r.action}`)}</Badge></td>
                <td>
                  <span className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {fields.filter((f) => r.values[f.key]).map((f) => <span key={f.key}><span className="text-muted">{f.heading}:</span> {r.values[f.key]}</span>)}
                  </span>
                </td>
                <td className="text-sm">
                  {r.errors.map((e, i) => <div key={i} className="text-bad">{tt(t, e.key, e.params)}</div>)}
                  {r.changes?.map((ch) => (
                    <div key={ch.field}><span className="text-muted">{tt(t, `io.f.${ch.field}`)}:</span> <s className="text-muted">{shown(t, ch.old)}</s> → <b>{shown(t, ch.new)}</b></div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
    </>
  );
}

const shown = (t: T, v: string | null) => (v === null || v === "" ? "—" : v === "true" ? t("common.yes") : v === "false" ? t("common.no") : v);
