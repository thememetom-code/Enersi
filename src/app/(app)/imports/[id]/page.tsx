import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { importRuns } from "@/db/schema";
import { requirePage } from "@/server/auth";
import { RunReport } from "../report";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const c = await requirePage("imports");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [run] = await getDb().select().from(importRuns).where(eq(importRuns.id, id));
  if (!run) notFound();
  return (
    <Shell c={c} active="/imports">
      <PageHeader title={c.t("imports.title")} actions={<LinkButton href="/imports">{c.t("common.back")}</LinkButton>} />
      <RunReport t={c.t} run={run} />
    </Shell>
  );
}
