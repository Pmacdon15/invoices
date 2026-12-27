import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Database migrations: every `.sql` file in `migrations/`, in name order.
 *
 * They run on every production deploy (`bun run build` on Vercel), all in one
 * transaction, so each file must be safe to run again (`IF NOT EXISTS`, and
 * updates that only touch rows still missing their value). Add a new file
 * for each schema change instead of editing an old one. `schema.sql` is never
 * run here: it drops every table to build a fresh database.
 */
export const MIGRATIONS_DIR = "migrations";

/** Each migration file's statements, comment lines removed, in run order. */
export function migrationStatements(root = process.cwd()): string[] {
  const dir = join(root, MIGRATIONS_DIR);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .flatMap((name) => splitStatements(readFileSync(join(dir, name), "utf8")));
}

/** Splits SQL into statements. Comment lines go first, so a `;` in one can't split. */
export function splitStatements(sql: string): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

type Env = Record<string, string | undefined>;

/** The database to migrate: DATABASE_URL, or POSTGRES_URL from older Neon setups. */
export const databaseUrl = (env: Env) => env.DATABASE_URL ?? env.POSTGRES_URL;

/**
 * Why migrations should be skipped in this environment, or null to run them.
 * Only production deploys migrate: preview deploys share the production
 * database, so a pull request's migration must not reach it before merge.
 * MIGRATE_DATABASE=1 runs them anywhere (e.g. against a local database).
 */
export function skipReason(env: Env): string | null {
  const url = databaseUrl(env);
  const forced = env.MIGRATE_DATABASE === "1";
  if (env.VERCEL_ENV !== "production" && !forced) {
    return `not a production deploy (VERCEL_ENV=${env.VERCEL_ENV ?? "unset"})`;
  }
  if (!url) return "DATABASE_URL is not set";
  return null;
}

/** Runs every statement in one transaction; a failure rolls them all back. */
export type RunInTransaction = (
  url: string,
  statements: string[],
) => Promise<void>;

export async function runMigrations({
  env,
  run,
  root = process.cwd(),
  log = console.log,
}: {
  env: Env;
  run: RunInTransaction;
  root?: string;
  log?: (message: string) => void;
}): Promise<number> {
  const reason = skipReason(env);
  if (reason) {
    log(`[migrate] Skipped: ${reason}.`);
    return 0;
  }
  const statements = migrationStatements(root);
  await run(databaseUrl(env) as string, statements);
  log(`[migrate] Applied ${statements.length} statements.`);
  return statements.length;
}
