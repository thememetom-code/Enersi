import { redirect } from "next/navigation";
import { Button, Field, Flash, Input } from "@/components/ui";
import { LOCK_MINUTES } from "@/domain/auth/session";
import { current, guestT } from "@/server/auth";
import { signInAction } from "../actions";
import { AuthCard } from "../auth-card";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (await current()) redirect("/");
  const { t, locale } = await guestT();
  const { e } = await searchParams;
  const error = e === "locked" ? t("signin.locked", { minutes: LOCK_MINUTES }) : e === "expired" ? t("signin.expired") : e ? t("signin.invalid") : null;
  return (
    <AuthCard title={t("signin.title")} subtitle={t("signin.subtitle")} locale={locale} back="/sign-in">
      <Flash error={error} />
      <form action={signInAction} className="flex flex-col gap-4">
        <Field label={t("signin.login")}><Input name="login" autoComplete="username" required autoFocus /></Field>
        <Field label={t("signin.password")}><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <Button variant="primary" className="h-11">{t("signin.submit")}</Button>
      </form>
    </AuthCard>
  );
}
