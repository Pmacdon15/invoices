import { neon } from "@neondatabase/serverless";
import { runMigrations } from "./migrations";

/*
 * Applies `migrations/*.sql` to the database before `next build`, on
 * production deploys only. See scripts/migrations.ts.
 */
await runMigrations({
  env: process.env,
  run: async (url, statements) => {
    const sql = neon(url);
    await sql.transaction(statements.map((statement) => sql.query(statement)));
  },
});
