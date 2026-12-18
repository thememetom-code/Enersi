import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button, Field, Flash, Input } from "@/components/ui";
import { getDb } from "@/db/client";
import { getSession } from "@/domain/auth/session";
import { SESSION_COOKIE, guestT } from "@/server/auth";
import { codeAction } from "../../actions";
import { AuthCard } from "../../auth-card";

export default async function CodePage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const s = await getSession(getDb(), (await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) redirect("/sign-in?e=expired");
  if (s.stage === "full") redirect("/");
  if (s.stage === "totp_setup") redirect("/sign-in/setup");
  const { t, locale } = await guestT();
  const { e } = await searchParams;
  return (
    <AuthCard title={t("totp.title")} subtitle={t("totp.subtitle")} locale={locale} back="/sign-in/code">
      <Flash error={e ? t("totp.invalid") : null} />
      <form action={codeAction} className="flex flex-col gap-4">
        <input type="hidden" name="back" value="/sign-in/code" />
        <Field label={t("totp.code")}>
          <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus className="num tracking-[0.3em] text-lg" />
        </Field>
        <Button variant="primary" className="h-11">{t("totp.submit")}</Button>
      </form>
    </AuthCard>
  );
}
