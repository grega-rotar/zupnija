/**
 * Dev seed for the December 2026 meeting's browser checks (PRD §10), on a
 * database that has the migrations and an imported content dataset:
 *
 *   DATABASE_URL=…/zupnija_meeting node scripts/migrate.mjs
 *   DATABASE_URL=…/zupnija_meeting UPLOAD_DIR=… node scripts/import-sanity-content.mjs
 *   DATABASE_URL=…/zupnija_meeting npx tsx scripts/seed-meeting.ts
 *
 * Wipes the editor's tables (not content and media), loads seedParish and the
 * meeting's data, and applies the data migrations in the order production
 * gets them (after its content import): 0004, 0007, 0010, 0016–0018, 0014.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db";
import { seedParish } from "../src/test/seed";
import { seedMeeting } from "../src/test/seed-meeting";

const DATA_MIGRATIONS = ["0004_groups_zup13", "0007_zasebnost_text", "0010_name_without_smarna", "0016_o_zupniji_old_site", "0017_group_categories", "0018_person_visibility"];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed: NODE_ENV=production.");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: "snake_case" }) as unknown as Db;
  const run = async (name: string) => {
    const file = readFileSync(path.join(__dirname, "../drizzle", `${name}.sql`), "utf8");
    for (const stmt of file.split("--> statement-breakpoint")) if (stmt.replace(/--.*$/gm, "").trim()) await db.execute(sql.raw(stmt));
  };
  try {
    await db.transaction(async (tx) => {
      const rows = await tx.execute<{ tablename: string }>(sql`select tablename from pg_tables where schemaname = 'public' and tablename not in ('content', 'media')`);
      await tx.execute(sql.raw(`truncate ${rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity cascade`));
    });
    for (const m of DATA_MIGRATIONS) await run(m);
    const s = await seedParish(db);
    await seedMeeting(db, s);
    await run("0014_verouk_9th_grade_room");
    console.log("Seeded the meeting data (PRD §10).");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
