import { toLatin } from "@/lib/i18n/translit";

const LEGAL_FORMS = ["mchj", "ooo", "llc", "xk", "yatt", "aj", "qk", "chp", "ip", "oaj", "ao", "mas'uliyati cheklangan jamiyat"];

/**
 * A partner name reduced for comparison: same script, no quotes, no legal form, no punctuation.
 * «Кабел Олами» МЧЖ and "Kabel Olami" MCHJ both become "kabel olami".
 */
export function nameKey(name: string): string {
  let s = toLatin(name).toLowerCase().replace(/[ʻʼ'`‘’]/g, "");
  s = s.replace(/[«»"“”„()]/g, " ").replace(/[^a-z0-9 ]+/g, " ");
  const words = s.split(/\s+/).filter((w) => w && !LEGAL_FORMS.includes(w));
  return words.join(" ");
}
