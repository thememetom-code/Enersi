/** An error meant for the person using the app; `key` is a message key shown in their script. */
export class UserError extends Error {
  constructor(
    public readonly key: string,
    public readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "UserError";
  }
}

/** Postgres raised one of our own rules (ERRCODE P0001) or a constraint. */
export function dbRuleMessage(e: unknown): string | null {
  const err = (e as { cause?: unknown })?.cause ?? e;
  const code = (err as { code?: string })?.code;
  if (code === "P0001") return (err as Error).message;
  if (code === "23505") return "duplicate";
  if (code === "23P01") return "overlap";
  if (code === "23514") return "check";
  return null;
}
