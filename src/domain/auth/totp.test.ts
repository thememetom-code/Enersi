import { describe, expect, it } from "vitest";
import { checkTotp, currentTotp, newTotpSecret } from "./totp";

describe("authenticator codes", () => {
  const secret = newTotpSecret();
  const now = Date.UTC(2026, 11, 18, 9, 0, 0);
  it("accepts the current code and refuses it a second time", () => {
    const code = currentTotp(secret, now);
    const step = checkTotp(secret, code, null, now);
    expect(step).toBe(Math.floor(now / 30_000));
    expect(checkTotp(secret, code, step, now)).toBeNull();
  });
  it("accepts one step of clock drift, not more", () => {
    expect(checkTotp(secret, currentTotp(secret, now - 30_000), null, now)).not.toBeNull();
    expect(checkTotp(secret, currentTotp(secret, now - 90_000), null, now)).toBeNull();
  });
  it("refuses junk", () => {
    expect(checkTotp(secret, "12ab56", null, now)).toBeNull();
  });
});
