/**
 * Where this copy of ENERSI is reached. Live: https://new.en-ersi.uz.
 * Staging and local copies set APP_URL to their own address, so links in alerts
 * and the authenticator entry never point people at the wrong place.
 */
export const LIVE_URL = "https://new.en-ersi.uz";

export function appUrl(): string {
  return (process.env.APP_URL || (process.env.NODE_ENV === "production" ? LIVE_URL : "http://localhost:3000")).replace(/\/+$/, "");
}

export function isLive(): boolean {
  return appUrl() === LIVE_URL;
}

/** Name shown in alerts and in the authenticator app: "ENERSI", or "ENERSI (staging.…)" elsewhere. */
export function appLabel(): string {
  return isLive() ? "ENERSI" : `ENERSI (${new URL(appUrl()).host})`;
}

export function link(path: string): string {
  return appUrl() + (path.startsWith("/") ? path : `/${path}`);
}
