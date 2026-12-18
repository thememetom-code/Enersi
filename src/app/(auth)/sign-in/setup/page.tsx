import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Button, Field, Flash, Input } from "@/components/ui";
import { getDb } from "@/db/client";
import { beginTotpSetup, getSession } from "@/domain/auth/session";
import { totpUri } from "@/domain/auth/totp";
import { SESSION_COOKIE, guestT } from "@/server/auth";
import { codeAction } from "../../actions";
import { AuthCard } from "../../auth-card";

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const db = getDb();
  const s = await getSession(db, (await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) redirect("/sign-in?e=expired");
  if (s.stage === "full") redirect("/");
  if (s.stage === "totp") redirect("/sign-in/code");
  const secret = await beginTotpSetup(db, s);
  const svg = await QRCode.toString(totpUri(secret, s.user.email ?? s.user.phone ?? s.user.fullName), { type: "svg", margin: 1, width: 200 });
  const { t, locale } = await guestT();
  const { e } = await searchParams;
  return (
    <AuthCard title={t("totp.setup_title")} subtitle={t("totp.setup_subtitle")} locale={locale} back="/sign-in/setup">
      <Flash error={e ? t("totp.invalid") : null} />
      <div className="flex flex-col items-center gap-3">
        <div role="img" aria-label="QR" className="size-[200px]" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="m-0 text-xs text-muted text-center">{t("totp.manual")}<br /><code className="num text-ink text-[13px] break-all">{secret.match(/.{1,4}/g)!.join(" ")}</code></p>
      </div>
      <form action={codeAction} className="flex flex-col gap-4">
        <input type="hidden" name="back" value="/sign-in/setup" />
        <Field label={t("totp.code")}>
          <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className="num tracking-[0.3em] text-lg" />
        </Field>
        <Button variant="primary" className="h-11">{t("totp.submit")}</Button>
      </form>
    </AuthCard>
  );
}
