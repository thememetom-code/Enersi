import { describe, expect, it } from "vitest";
import { isProbeNoise } from "./alert-filter";

describe("alert filter", () => {
  it("drops malformed form posts from bots", () => {
    expect(isProbeNoise("Invalid forward reference.")).toBe(true);
    expect(isProbeNoise('The Server Reference ID did not match the expected format. Received "x".')).toBe(true);
  });
  it("keeps real errors", () => {
    expect(isProbeNoise('relation "core.users" does not exist')).toBe(false);
    expect(isProbeNoise(undefined)).toBe(false);
  });
});
