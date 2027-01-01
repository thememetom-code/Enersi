import { getDb } from "@/db/client";
import { historyFilter, queryHistory } from "@/domain/history";
import { formatDateTime } from "@/lib/format";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));

/** The change history as filtered on screen. Secret fields are never in the history to begin with. */
export async function GET(req: Request) {
  const c = await exportUser("history");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = historyFilter(sp);
  const { rows } = await queryHistory(getDb(), f, { all: true });
  const who = (r: (typeof rows)[number]) => r.actorName ?? (r.source === "import" ? t("history.source.import") : r.source === "migration" ? t("history.source.migration") : t("history.source.system"));
  return exportResponse(c.user.id, {
    page: "history", filters: { ...f, page: undefined }, format: sp.format ?? null,
    fileName: "history", sheet: t("history.title"), rows,
    columns: [
      { heading: t("history.when"), value: (r) => formatDateTime(r.at), width: 18 },
      { heading: t("history.who"), value: who, width: 24 },
      { heading: t("history.origin"), value: (r) => (r.origin === "old" ? t("history.origin_old") : t("history.origin_new")), width: 14 },
      { heading: t("history.table"), value: (r) => r.tableName, width: 20 },
      { heading: t("history.record_id"), value: (r) => r.recordId, width: 38 },
      { heading: t("history.what"), value: (r) => (r.action && ["create", "update", "archive", "restore"].includes(r.action) ? t(`history.action.${r.action}` as never) : r.action), width: 14 },
      {
        heading: t("history.changes"), width: 80,
        value: (r) => r.changes
          ? Object.entries(r.changes).filter(([k]) => k !== "id").map(([k, v]) => (r.action === "create" ? `${k}: ${show(v.new)}` : `${k}: ${show(v.old)} → ${show(v.new)}`)).join("; ")
          : r.summary,
      },
    ],
  });
}
