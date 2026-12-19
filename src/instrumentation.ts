/** Any server error in the app reaches the owner as an alert (Telegram / webhook), except bots' malformed posts. */
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const e = err as Error & { digest?: string };
  const { isProbeNoise } = await import("@/lib/alert-filter");
  if (isProbeNoise(e?.message)) {
    console.warn(`[probe] ${request.method} ${request.path}: ${e.message}`);
    return;
  }
  const { sendAlert } = await import("@/lib/alert");
  const { link: appUrlOf } = await import("@/lib/app-url");
  await sendAlert("иловада хато", `${request.method} ${appUrlOf(request.path)}\n${e?.message ?? String(err)}${e?.digest ? `\ndigest ${e.digest}` : ""}`);
}
