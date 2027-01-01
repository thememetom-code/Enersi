import { NextResponse } from "next/server";
import { writeXlsx } from "@/lib/sheets";
import { exportUser, notAllowed } from "@/server/export";
import { IMPORTS } from "@/server/imports";

/** An empty file with the right headings and two example rows. */
export async function GET() {
  const c = await exportUser("partners", "create");
  if (!c) return notAllowed();
  const io = IMPORTS.partners;
  const body = await writeXlsx(c.t("list.import"), io.spec.fields.map((f) => ({ heading: f.heading, value: (r: Record<string, string>) => r[f.key] ?? "", width: f.key === "name" ? 40 : 18 })), io.examples);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="partners-template.xlsx"',
      "cache-control": "no-store",
    },
  });
}
