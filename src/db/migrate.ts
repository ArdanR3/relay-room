import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

async function runMigration() {
  const connectionString =
    process.env.DIRECT_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    console.error("Set DIRECT_DATABASE_URL or DATABASE_URL before running migrations.");
    process.exit(1);
  }

  const sqlFile = path.resolve(process.cwd(), "drizzle", "0000_initial_relay_room.sql");
  const sqlText = fs.readFileSync(sqlFile, "utf8");

  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes("sslmode=require") || connectionString.includes("neon.tech")
      ? { rejectUnauthorized: false }
      : undefined,
  });

  try {
    await pool.query(sqlText);
    console.log("RelayRoom PostgreSQL schema migrated cleanly.");
  } finally {
    await pool.end();
  }
}

runMigration().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
