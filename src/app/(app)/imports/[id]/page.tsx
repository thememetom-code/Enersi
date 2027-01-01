import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { importRuns } from "@/db/schema";
import { requirePage } from "@/server/auth";
import { readList } from "@/lib/list";
import { FINDING_LIST, RunReport } from "../report";

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("imports");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [run] = await getDb().select().from(importRuns).where(eq(importRuns.id, id));
  if (!run) notFound();
  return (
    <Shell c={c} active="/imports">
      <PageHeader title={c.t("imports.title")} actions={<LinkButton href="/imports">{c.t("common.back")}</LinkButton>} />
      <RunReport t={c.t} run={run} base={`/imports/${run.id}`} state={readList(await searchParams, FINDING_LIST)} />
    </Shell>
  );
}
