import Link from "next/link";
import { desc, count, eq, isNull } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { Badge, Card, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { importRuns, unitIssues, users } from "@/db/schema";
import { countOpenDuplicates } from "@/domain/partners";
import { can } from "@/domain/access/access";
import { formatDateTime } from "@/lib/format";
import { current } from "@/server/auth";
import { redirect } from "next/navigation";

const STATUS_TONE = { ok: "green", mismatch: "amber", failed: "red", running: "blue" } as const;

export default async function Home() {
  const c = await current();
  if (!c) redirect("/sign-in");
  const { t, access } = c;
  const db = getDb();
  const cards: React.ReactNode[] = [];
  if (can(access, "imports", "view")) {
    const [run] = await db.select().from(importRuns).orderBy(desc(importRuns.startedAt)).limit(1);
    cards.push(
      <Stat key="imp" label={t("nav.imports")} href="/imports"
        value={run ? <Badge tone={STATUS_TONE[run.status]}>{t(`imports.status.${run.status}` as never)}</Badge> : <span className="text-sm text-muted">{t("imports.none")}</span>}
        note={run ? formatDateTime(run.startedAt) : undefined} />,
    );
  }
  if (can(access, "partners", "view")) {
    const n = await countOpenDuplicates(db);
    cards.push(<Stat key="dup" label={t("partners.duplicates")} href="/partners/duplicates" value={<span className="num text-[26px] font-bold">{n}</span>} />);
  }
  if (can(access, "catalog", "view")) {
    const [r] = await db.select({ n: count() }).from(unitIssues).where(eq(unitIssues.status, "open"));
    cards.push(<Stat key="units" label={t("catalog.issues")} href="/catalog/issues" value={<span className="num text-[26px] font-bold">{r?.n ?? 0}</span>} />);
  }
  if (can(access, "users", "view")) {
    const [r] = await db.select({ n: count() }).from(users).where(isNull(users.archivedAt));
    cards.push(<Stat key="users" label={t("nav.users")} href="/users" value={<span className="num text-[26px] font-bold">{r?.n ?? 0}</span>} />);
  }
  return (
    <Shell c={c} active="/">
      <PageHeader title={t("nav.home")} subtitle={c.user.fullName} />
      {cards.length ? <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">{cards}</div> : <Card><p className="m-0 text-sm text-ink-2">{t("common.empty")}</p></Card>}
    </Shell>
  );
}

function Stat({ label, value, note, href }: { label: string; value: React.ReactNode; note?: string; href: string }) {
  return (
    <Link href={href} className="bg-white border border-line rounded-[14px] px-5 py-[18px] flex flex-col gap-2 !text-ink hover:border-field">
      <span className="text-[13px] text-ink-2 font-medium">{label}</span>
      {value}
      {note && <span className="text-xs text-muted">{note}</span>}
    </Link>
  );
}
