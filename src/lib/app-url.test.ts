import { afterEach, describe, expect, it, vi } from "vitest";
import { appLabel, appUrl, isLive, link } from "./app-url";

afterEach(() => vi.unstubAllEnvs());

describe("app address", () => {
  it("is new.en-ersi.uz in production when nothing is set", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(appUrl()).toBe("https://new.en-ersi.uz");
    expect(isLive()).toBe(true);
    expect(appLabel()).toBe("ENERSI");
  });
  it("marks any other address, so staging is never mistaken for live", () => {
    vi.stubEnv("APP_URL", "https://staging.new.en-ersi.uz/");
    expect(isLive()).toBe(false);
    expect(appLabel()).toBe("ENERSI (staging.new.en-ersi.uz)");
    expect(link("imports/7")).toBe("https://staging.new.en-ersi.uz/imports/7");
  });
});
