import { authenticator } from "otplib";
import { appLabel } from "@/lib/app-url";

authenticator.options = { step: 30, window: 1, digits: 6 };

export function newTotpSecret(): string {
  return authenticator.generateSecret(20);
}

export function totpUri(secret: string, account: string): string {
  return authenticator.keyuri(account, appLabel(), secret);
}

/**
 * Check a 6-digit code. Returns the accepted time step, or null.
 * A step at or before `lastStep` is refused, so one code works once.
 */
export function checkTotp(secret: string, code: string, lastStep: number | null, now = Date.now()): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const current = Math.floor(now / 30_000);
  for (const delta of [0, -1, 1]) {
    const step = current + delta;
    if (lastStep !== null && step <= lastStep) continue;
    const expected = authenticator.clone({ epoch: step * 30_000, window: 0 }).generate(secret);
    if (expected === clean) return step;
  }
  return null;
}

export function currentTotp(secret: string, now = Date.now()): string {
  return authenticator.clone({ epoch: now, window: 0 }).generate(secret);
}
