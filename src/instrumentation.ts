/** Any server error in the app reaches the owner as an alert (Telegram / webhook). */
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { sendAlert } = await import("@/lib/alert");
  const { link: appUrlOf } = await import("@/lib/app-url");
  const e = err as Error & { digest?: string };
  await sendAlert("иловада хато", `${request.method} ${appUrlOf(request.path)}\n${e?.message ?? String(err)}${e?.digest ? `\ndigest ${e.digest}` : ""}`);
}
