import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import type { Locale } from "@/lib/i18n";
import { guestLocaleAction } from "./actions";

export function AuthCard({ title, subtitle, children, locale, back }: { title: string; subtitle: string; children: ReactNode; locale: Locale; back: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-page">
      <div className="w-full max-w-[420px] flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <span className="size-[44px] rounded-xl bg-brand text-brand-ink flex items-center justify-center"><Icon name="bolt" size={24} /></span>
          <span className="text-xl font-bold tracking-[0.06em]">ENERSI</span>
        </div>
        <section className="bg-white border border-line rounded-[14px] p-6 flex flex-col gap-5">
          <div>
            <h1 className="m-0 text-[22px] font-bold">{title}</h1>
            <p className="mt-1.5 mb-0 text-sm text-ink-2">{subtitle}</p>
          </div>
          {children}
        </section>
        <form action={guestLocaleAction} className="flex justify-center gap-1 text-sm">
          <input type="hidden" name="back" value={back} />
          <button name="locale" value="cyrl" aria-pressed={locale === "cyrl"} className="h-10 px-3 rounded-lg border-0 bg-transparent cursor-pointer text-ink-2 aria-pressed:font-semibold aria-pressed:text-ink">Кирилл</button>
          <button name="locale" value="latn" aria-pressed={locale === "latn"} className="h-10 px-3 rounded-lg border-0 bg-transparent cursor-pointer text-ink-2 aria-pressed:font-semibold aria-pressed:text-ink">Lotin</button>
        </form>
      </div>
    </main>
  );
}
