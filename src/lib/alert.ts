/**
 * Error alerts to the owner: Telegram (ALERT_TELEGRAM_BOT_TOKEN + ALERT_TELEGRAM_CHAT_ID)
 * and/or a webhook (ALERT_WEBHOOK_URL, e.g. an email relay). Without either, alerts go to the log.
 * An alert never throws: a broken alert channel must not hide the original error.
 */
import { appLabel } from "./app-url";

export async function sendAlert(title: string, body: string): Promise<boolean> {
  const text = `${appLabel()}: ${title}\n\n${body}`.slice(0, 3900);
  let sent = false;
  const token = process.env.ALERT_TELEGRAM_BOT_TOKEN;
  const chat = process.env.ALERT_TELEGRAM_CHAT_ID;
  try {
    if (token && chat) {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      });
      sent ||= r.ok;
    }
    const hook = process.env.ALERT_WEBHOOK_URL;
    if (hook) {
      const r = await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, text }), signal: AbortSignal.timeout(10_000) });
      sent ||= r.ok;
    }
  } catch (e) {
    console.error("[alert] could not send:", e);
  }
  if (!sent) console.error(`[alert] ${title}\n${body}`);
  return sent;
}
