/**
 * Set a login's password from the PASSWORD environment variable (spaces and line breaks at the ends trimmed),
 * clear any lockout and sign out its sessions. The authenticator app setup is kept.
 *   PASSWORD=... pnpm tsx scripts/reset-password.ts --email you@example.uz
 * Prints the owner logins' emails (never a password), so the right email can be typed exactly.
 */
import { parseArgs } from "node:util";
import { eq, sql } from "drizzle-orm";
import { createDb, createPool } from "../src/db/client";
import { users } from "../src/db/schema";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../src/domain/auth/password";
import { revokeAllSessions } from "../src/domain/auth/session";
import { normalizeEmail } from "../src/domain/identifiers";

const { values } = parseArgs({ options: { email: { type: "string" } } });
const password = (process.env.PASSWORD ?? "").trim();
const pool = createPool();
const db = createDb(pool);
try {
  const owners = await pool.query<{ email: string | null; full_name: string; archived: boolean; locked: boolean }>(
    `select u.email, u.full_name, u.archived_at is not null archived, coalesce(u.locked_until > now(), false) locked
       from core.users u join core.user_company_roles r on r.user_id = u.id join core.roles ro on ro.id = r.role_id
      where ro.code = 'owner' group by u.id order by u.created_at`,
  );
  console.log("owner logins:", JSON.stringify(owners.rows));
  if (!values.email) throw new Error("--email is required");
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`password shorter than ${MIN_PASSWORD_LENGTH} characters after trimming`);
  const email = normalizeEmail(values.email);
  if (!email) throw new Error(`not a valid email: ${values.email}`);
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!u) throw new Error(`no login with email ${email}`);
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.source', 'system', true)`);
    await tx.update(users).set({ passwordHash, failedAttempts: 0, lockedUntil: null }).where(eq(users.id, u.id));
  });
  await revokeAllSessions(db, u.id);
  console.log(`password set for ${email} (${password.length} characters after trimming); lockout cleared`);
} finally {
  await pool.end();
}
