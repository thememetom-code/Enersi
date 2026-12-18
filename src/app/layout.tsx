import type { Metadata } from "next";
import type { ReactNode } from "react";
import { current, guestT } from "@/server/auth";
import { themeStyle } from "@/lib/themes";
import "./globals.css";

export const metadata: Metadata = { title: "ENERSI", robots: { index: false, follow: false } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const c = await current();
  const locale = c?.locale ?? (await guestT()).locale;
  return (
    <html lang={locale === "latn" ? "uz-Latn" : "uz-Cyrl"}>
      <body style={themeStyle(c?.theme ?? "navy") as React.CSSProperties}>{children}</body>
    </html>
  );
}
