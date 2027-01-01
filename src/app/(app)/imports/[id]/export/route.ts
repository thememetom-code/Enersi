import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { importRuns } from "@/db/schema";
import { isUuid, readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";
import { FINDING_LIST, findingLabel, listFindings } from "../../report";

/** One night's checks as filtered on screen. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await exportUser("imports");
  if (!c) return notAllowed();
  const { id } = await params;
  if (!isUuid(id)) return notAllowed();
  const [run] = await getDb().select().from(importRuns).where(eq(importRuns.id, id));
  if (!run) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, FINDING_LIST);
  const rows = await listFindings(id, ls);
  return exportResponse(c.user.id, {
    page: "imports", filters: { run: id, q: ls.q, ...ls.f }, format: sp.format ?? null,
    fileName: `nightly-${run.startedAt.toISOString().slice(0, 10)}`, dated: false, sheet: t("imports.title"), rows,
    columns: [
      { heading: t("imports.checks"), value: (f) => findingLabel(t, f.kind), width: 28 },
      { heading: t("history.record"), value: (f) => f.subject, width: 48 },
      { heading: t("imports.expected"), value: (f) => f.expected, width: 18 },
      { heading: t("imports.actual"), value: (f) => f.actual, width: 18 },
      { heading: t("common.status"), value: (f) => (f.ok ? t("imports.match") : t("imports.status.mismatch")), width: 14 },
      { heading: t("common.note"), value: (f) => (f.detail ? JSON.stringify(f.detail) : null), width: 48 },
    ],
  });
}
