import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type RelayDatabase = NodePgDatabase<typeof schema>;

declare global {
  var __relayRoomPool: Pool | undefined;
  var __relayRoomDb: RelayDatabase | undefined;
}

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalThis.__relayRoomPool) {
    globalThis.__relayRoomPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 8_000,
      ssl: connectionString.includes("sslmode=require") || connectionString.includes("neon.tech")
        ? { rejectUnauthorized: false }
        : undefined,
    });
  }

  return globalThis.__relayRoomPool;
}

export function getDb(): RelayDatabase {
  if (!globalThis.__relayRoomDb) {
    globalThis.__relayRoomDb = drizzle(getPool(), { schema });
  }
  return globalThis.__relayRoomDb;
}
