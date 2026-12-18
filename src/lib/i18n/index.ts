import { type MessageKey, messages } from "./messages";
import { toLatin } from "./translit";

export type Locale = "cyrl" | "latn";
export type { MessageKey };

const latinCache = new Map<string, string>();

export function translate(locale: Locale, key: MessageKey | string, params: Record<string, string | number> = {}): string {
  const base = (messages as Record<string, string>)[key] ?? key;
  let text = base;
  if (locale === "latn") {
    text = latinCache.get(base) ?? toLatin(base);
    latinCache.set(base, text);
  }
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}

export type T = (key: MessageKey, params?: Record<string, string | number>) => string;
export function makeT(locale: Locale): T {
  return (key, params) => translate(locale, key, params);
}
