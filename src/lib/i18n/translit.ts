/**
 * Uzbek Cyrillic → Uzbek Latin (the 1995 alphabet, with ʻ U+02BB and ʼ U+02BC).
 * Used for screen texts only; names and notes people type are shown as typed.
 */
const MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "gʻ", д: "d", ё: "yo", ж: "j", з: "z", и: "i", й: "y",
  к: "k", қ: "q", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ў: "oʻ", ф: "f", х: "x", ҳ: "h", ч: "ch", ш: "sh", ъ: "ʼ", ь: "", э: "e", ю: "yu", я: "ya",
  ы: "i", щ: "sh",
};
const VOWELS = new Set("аеёиоуўэюяы");

function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase();
}
function isLetter(ch: string | undefined): boolean {
  return !!ch && ch.toLowerCase() !== ch.toUpperCase();
}

export function toLatin(input: string): string {
  const chars = [...input];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    const lower = ch.toLowerCase();
    const prev = chars[i - 1]?.toLowerCase();
    const next = chars[i + 1];
    let latin: string;
    if (lower === "е") {
      // "ye" at the start of a word and after a vowel or a hard/soft sign.
      latin = !isLetter(prev) || VOWELS.has(prev!) || prev === "ъ" || prev === "ь" ? "ye" : "e";
    } else if (lower === "ц") {
      // "ts" after a vowel (Акция → Aksiya is the exception people accept), "s" elsewhere (Цех → Sex, the official spelling).
      latin = prev && VOWELS.has(prev) ? "ts" : "s";
    } else if (lower in MAP) {
      latin = MAP[lower]!;
    } else {
      out += ch;
      continue;
    }
    if (isUpper(ch) && latin.length > 0) {
      // Whole word in capitals → keep capitals (ШАРТНОМА → SHARTNOMA); else capitalise first letter (Шарт → Shart).
      const wordUpper = (next !== undefined && isLetter(next) && isUpper(next)) || (prev !== undefined && isLetter(chars[i - 1]) && isUpper(chars[i - 1]!) && !isLetter(next));
      latin = wordUpper ? latin.toUpperCase() : latin[0]!.toUpperCase() + latin.slice(1);
    }
    out += latin;
  }
  return out;
}
