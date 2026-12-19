/**
 * Requests no page of ours ever sends: malformed form posts from bots that probe every Next.js site.
 * They are refused by the framework and harm nothing, so they are logged but not sent as alerts.
 */
const PROBE_ERRORS = [
  "Invalid forward reference",
  "Server Reference ID did not match the expected format",
  "Failed to find Server Action",
];

export function isProbeNoise(message: string | undefined): boolean {
  return !!message && PROBE_ERRORS.some((p) => message.includes(p));
}
