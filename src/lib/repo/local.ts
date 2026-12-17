import "server-only";
import { MemoryRepo, MemoryStore } from "./memory";

export const LOCAL_USER_ID = "00000000-0000-4000-8000-000000000001";

const globalForStore = globalThis as typeof globalThis & {
  __pixelpilotMemoryStore?: MemoryStore;
};

/**
 * Shared in-process MemoryStore used when Supabase is not configured.
 * Allows the full studio, generation, refinement, versioning, and exports
 * to work without a database or login.
 */
export function getLocalStore(): MemoryStore {
  if (!globalForStore.__pixelpilotMemoryStore) {
    globalForStore.__pixelpilotMemoryStore = new MemoryStore();
  }
  return globalForStore.__pixelpilotMemoryStore;
}

export function getLocalRepo(): MemoryRepo {
  return new MemoryRepo(getLocalStore(), LOCAL_USER_ID);
}
