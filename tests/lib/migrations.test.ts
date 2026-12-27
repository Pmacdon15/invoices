// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";
import {
  migrationStatements,
  runMigrations,
  skipReason,
  splitStatements,
} from "../../scripts/migrations";

const DB = "postgres://user:pass@example.neon.tech/db";

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "migrations-"));
  mkdirSync(join(root, "migrations"));
  for (const [name, sql] of Object.entries(files)) {
    writeFileSync(join(root, "migrations", name), sql);
  }
  return root;
}

describe("splitStatements", () => {
  it("drops comment lines before splitting, so a ; in a comment can't split", () => {
    expect(
      splitStatements(
        "-- adds a; column\nALTER TABLE a ADD COLUMN b TEXT;\n\n  -- done\nSELECT 1;\n",
      ),
    ).toEqual(["ALTER TABLE a ADD COLUMN b TEXT", "SELECT 1"]);
  });
});

describe("migrationStatements", () => {
  it("reads only .sql files, in name order", () => {
    const root = fixture({
      "2026-02-01-b.sql": "SELECT 2;",
      "2026-01-01-a.sql": "SELECT 1;",
      "README.md": "SELECT 3;",
    });
    expect(migrationStatements(root)).toEqual(["SELECT 1", "SELECT 2"]);
  });
});

describe("skipReason", () => {
  it("runs on production deploys with a database", () => {
    expect(skipReason({ VERCEL_ENV: "production", DATABASE_URL: DB })).toBe(
      null,
    );
    expect(skipReason({ VERCEL_ENV: "production", POSTGRES_URL: DB })).toBe(
      null,
    );
  });

  it("skips preview deploys, which share the production database", () => {
    expect(skipReason({ VERCEL_ENV: "preview", DATABASE_URL: DB })).toBe(
      "not a production deploy (VERCEL_ENV=preview)",
    );
  });

  it("skips CI and local builds unless forced", () => {
    expect(skipReason({ DATABASE_URL: DB })).toBe(
      "not a production deploy (VERCEL_ENV=unset)",
    );
    expect(skipReason({ MIGRATE_DATABASE: "1", DATABASE_URL: DB })).toBe(null);
  });

  it("skips without a database URL", () => {
    expect(skipReason({ VERCEL_ENV: "production" })).toBe(
      "DATABASE_URL is not set",
    );
  });
});

describe("runMigrations", () => {
  it("runs every statement in one transaction on production", async () => {
    const root = fixture({ "a.sql": "SELECT 1;\nSELECT 2;" });
    const run = vi.fn(async () => {});
    const log = vi.fn();
    const count = await runMigrations({
      env: { VERCEL_ENV: "production", DATABASE_URL: DB },
      run,
      root,
      log,
    });
    expect(count).toBe(2);
    expect(run).toHaveBeenCalledWith(DB, ["SELECT 1", "SELECT 2"]);
    expect(log).toHaveBeenCalledWith("[migrate] Applied 2 statements.");
  });

  it("does nothing when skipped", async () => {
    const run = vi.fn(async () => {});
    const log = vi.fn();
    const count = await runMigrations({
      env: { VERCEL_ENV: "preview", DATABASE_URL: DB },
      run,
      log,
    });
    expect(count).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      "[migrate] Skipped: not a production deploy (VERCEL_ENV=preview).",
    );
  });

  it("uses the working directory and console by default", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runMigrations({ env: {}, run: async () => {} });
    expect(log).toHaveBeenCalledWith(
      "[migrate] Skipped: not a production deploy (VERCEL_ENV=unset).",
    );
  });
});

describe("the repo's migrations", () => {
  // Every file runs on every production deploy, so each must be safe to run
  // again on a database that already has it.
  it("apply cleanly to the current schema, twice", async () => {
    const pg = new PGlite();
    await pg.exec(readFileSync("schema.sql", "utf8"));
    for (let run = 0; run < 2; run++) {
      await pg.transaction(async (tx) => {
        for (const statement of migrationStatements()) {
          await tx.exec(statement);
        }
      });
    }
    const { rows } = await pg.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' order by table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "customers",
      "invoice_items",
      "invoices",
      "org_settings",
      "products",
      "quote_items",
      "quotes",
    ]);
    await pg.close();
  }, 30_000);
});
