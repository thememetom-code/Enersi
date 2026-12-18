import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { Button, Card, Field, Flash, Input, PageHeader } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/domain/auth/password";
import { THEMES, type ThemeName } from "@/lib/themes";
import { current } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { changePasswordAction, preferencesAction } from "../users/actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await current();
  if (!c) redirect("/sign-in");
  const { t } = c;
  return (
    <Shell c={c} active="/settings">
      <PageHeader title={t("prefs.title")} subtitle={c.user.email ?? c.user.phone ?? ""} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card>
        <form action={preferencesAction} className="flex flex-col gap-5">
          <fieldset className="border-0 p-0 m-0">
            <legend className="text-[13px] font-semibold text-label mb-2">{t("prefs.script")}</legend>
            <div className="flex gap-3">
              {(["cyrl", "latn"] as const).map((l) => (
                <label key={l} className="flex items-center gap-2 h-11 px-4 rounded-[10px] border border-field bg-white cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary-soft text-sm font-semibold">
                  <input type="radio" name="locale" value={l} defaultChecked={c.locale === l} className="accent-[var(--primary)]" />{t(l === "cyrl" ? "prefs.cyrl" : "prefs.latn")}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="border-0 p-0 m-0">
            <legend className="text-[13px] font-semibold text-label mb-2">{t("prefs.theme")}</legend>
            <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
              {(Object.keys(THEMES) as ThemeName[]).map((name) => {
                const th = THEMES[name];
                return (
                  <label key={name} className="flex items-center gap-3 p-3 rounded-xl border border-line bg-white cursor-pointer has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-ring">
                    <input type="radio" name="theme" value={name} defaultChecked={c.theme === name} className="accent-[var(--primary)]" />
                    <span className="flex gap-1" aria-hidden="true">
                      <span className="size-6 rounded-md border border-line" style={{ background: th.sidebar }} />
                      <span className="size-6 rounded-md" style={{ background: th.primary }} />
                      <span className="size-6 rounded-md border border-line" style={{ background: th.bg }} />
                    </span>
                    <span className="text-sm font-semibold">{t(`theme.${name}`)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <Button variant="primary" className="self-start">{t("common.save")}</Button>
        </form>
      </Card>
      <Card title={t("prefs.password")}>
        <form action={changePasswordAction} className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))] items-end">
          <Field label={t("prefs.current_password")}><Input name="current" type="password" required autoComplete="current-password" /></Field>
          <Field label={t("prefs.new_password")} hint={t("error.password_short", { min: MIN_PASSWORD_LENGTH })}><Input name="next" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" /></Field>
          <Button>{t("common.save")}</Button>
        </form>
      </Card>
    </Shell>
  );
}
