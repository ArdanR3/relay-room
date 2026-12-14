import { hasDatabaseUrl } from "@/db";
import type { RelayStore } from "./interface";
import { MemoryRelayStore } from "./memoryStore";
import { PostgresRelayStore } from "./postgresStore";

declare global {
  var __relayRoomMemoryStore: MemoryRelayStore | undefined;
  var __relayRoomPostgresStore: PostgresRelayStore | undefined;
}

export function getRelayStore(): RelayStore {
  if (hasDatabaseUrl()) {
    if (!globalThis.__relayRoomPostgresStore) {
      globalThis.__relayRoomPostgresStore = new PostgresRelayStore();
    }
    return globalThis.__relayRoomPostgresStore;
  }

  if (!globalThis.__relayRoomMemoryStore) {
    globalThis.__relayRoomMemoryStore = new MemoryRelayStore();
  }
  return globalThis.__relayRoomMemoryStore;
}

export * from "./interface";
export { MemoryRelayStore } from "./memoryStore";
export { PostgresRelayStore } from "./postgresStore";
