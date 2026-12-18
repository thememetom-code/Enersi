/** Login identifiers: lower-case email, or phone in +998XXXXXXXXX form. */
export function normalizeEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
}

export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");
  let d = digits.startsWith("+") ? digits.slice(1) : digits;
  if (/^\d{9}$/.test(d)) d = "998" + d; // local Uzbek number, e.g. 90 123 45 67
  return /^\d{9,15}$/.test(d) ? "+" + d : null;
}

export function parseIdentifier(input: string): { email: string } | { phone: string } | null {
  if (input.includes("@")) {
    const email = normalizeEmail(input);
    return email ? { email } : null;
  }
  const phone = normalizePhone(input);
  return phone ? { phone } : null;
}
