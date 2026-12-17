import "server-only";
import type { ProjectBundle } from "@/lib/types";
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

/**
 * Hydrate the in-process MemoryStore from a client-supplied ProjectBundle when
 * a serverless invocation lands on a fresh container that has not seen this project yet.
 */
export function seedLocalBundle(bundle: ProjectBundle): void {
  const store = getLocalStore();
  const projectId = bundle.project.id;
  if (store.projects.has(projectId)) return;

  store.projects.set(projectId, { ...bundle.project, userId: LOCAL_USER_ID });
  for (const p of bundle.prompts) {
    if (!store.prompts.some((existing) => existing.id === p.id)) store.prompts.push({ ...p });
  }
  if (bundle.uxPlan) store.uxPlans.set(projectId, bundle.uxPlan);
  if (bundle.designSystem) store.designSystems.push({ ...bundle.designSystem });
  for (const s of bundle.screens) {
    store.screens.set(s.id, { ...s });
  }
  for (const a of bundle.assets) {
    store.assets.set(a.id, { ...a });
  }
  for (const r of bundle.runs) {
    store.runs.set(r.id, { ...r, userId: LOCAL_USER_ID });
  }
}
