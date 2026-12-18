import Link from "next/link";
import type { ReactNode } from "react";
import { navFor } from "@/domain/access/nav";
import type { Current } from "@/server/auth";
import { signOutAction } from "@/app/(auth)/actions";
import { Icon } from "./icons";

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/** The app frame from the design mockups: dark sidebar, light content area. */
export function Shell({ c, active, children }: { c: Current; active: string; children: ReactNode }) {
  const { t } = c;
  const nav = navFor(c.access);
  const link = (href: string, label: string, icon: Parameters<typeof Icon>[0]["name"]) => {
    const on = active === href || active.startsWith(href + "/");
    return (
      <Link key={href} href={href} aria-current={on ? "page" : undefined}
        className={`flex items-center gap-3 px-3 py-[9px] rounded-lg text-sm font-medium ${on ? "bg-primary !text-white" : "!text-sidebar-text hover:bg-sidebar-hover hover:!text-sidebar-strong"}`}>
        <Icon name={icon} /><span className="flex-1">{label}</span>
      </Link>
    );
  };
  return (
    <div className="min-h-screen flex flex-wrap items-stretch bg-page">
      <aside className="flex-[1_1_240px] max-w-full lg:max-w-[260px] bg-sidebar px-3.5 py-5 box-border flex flex-col gap-[22px] border-r border-sidebar-border">
        <Link href="/" className="flex items-center gap-3 px-1.5 !no-underline">
          <span className="size-[38px] rounded-[10px] bg-brand text-brand-ink flex items-center justify-center"><Icon name="bolt" size={20} /></span>
          <span>
            <span className="block text-sidebar-strong font-bold text-[17px] tracking-[0.06em]">{t("app.name")}</span>
            <span className="block text-sidebar-muted text-xs">{t("app.tagline")}</span>
          </span>
        </Link>
        <div className="px-3 py-2 rounded-[10px] bg-sidebar-hover border border-sidebar-border">
          <span className="block text-[11px] text-sidebar-muted">{t("nav.companies_seen")}</span>
          <span className="block text-sm font-semibold text-sidebar-strong">{c.access.companies.map((x) => x.companyName).join(", ") || "—"}</span>
        </div>
        <nav aria-label={t("nav.menu")} className="flex flex-col gap-0.5">
          {link("/", t("nav.home"), "home")}
          {nav.filter((n) => n.group === "main").map((n) => link(n.href, t(n.label), n.icon))}
          {nav.some((n) => n.group === "control") && (
            <div className="text-sidebar-muted text-[11px] font-semibold tracking-[0.08em] px-3 pt-[18px] pb-1.5">{t("nav.control")}</div>
          )}
          {nav.filter((n) => n.group === "control").map((n) => link(n.href, t(n.label), n.icon))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 pt-3 border-t border-sidebar-border">
          <Link href="/settings" className="flex items-center gap-2.5 px-2 py-1 rounded-lg hover:bg-sidebar-hover !no-underline">
            <span className="size-9 rounded-full bg-sidebar-border text-sidebar-strong text-[13px] font-semibold flex items-center justify-center">{initials(c.user.fullName)}</span>
            <span className="min-w-0">
              <span className="block text-sidebar-strong text-sm font-semibold truncate">{c.user.fullName}</span>
              <span className="block text-sidebar-muted text-xs truncate">{t("nav.settings")}</span>
            </span>
          </Link>
          <form action={signOutAction}>
            <button type="submit" className="w-full flex items-center gap-3 px-3 py-[9px] rounded-lg text-sm font-medium text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-strong bg-transparent border-0 cursor-pointer">
              <Icon name="logout" />{t("nav.sign_out")}
            </button>
          </form>
        </div>
      </aside>
      <main className="flex-[999_1_560px] min-w-0 px-4 sm:px-8 pt-7 pb-10 box-border flex flex-col gap-[22px]">{children}</main>
    </div>
  );
}
