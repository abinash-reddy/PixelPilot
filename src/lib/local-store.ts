import type { ProjectBundle, ProjectSummary } from "./types";

const LIST_KEY = "pixelpilot:local:projects";
const projectKey = (id: string) => `pixelpilot:local:project:${id}`;

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

export function toProjectSummary(bundle: ProjectBundle): ProjectSummary {
  const { project, screens, prompts } = bundle;
  return {
    id: project.id,
    name: project.name,
    appType: project.appType,
    platform: project.platform,
    status: project.status,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    screenCount: screens.length,
    prompt: prompts.find((p) => p.kind === "initial")?.content ?? null,
  };
}

export function saveLocalProjectBundle(bundle: ProjectBundle): void {
  writeJson(projectKey(bundle.project.id), bundle);
  const summary = toProjectSummary(bundle);
  const list = listLocalProjectSummaries().filter((item) => item.id !== summary.id);
  writeJson(LIST_KEY, [summary, ...list]);
}

export function loadLocalProjectBundle(id: string): ProjectBundle | null {
  return readJson<ProjectBundle>(projectKey(id));
}

export function listLocalProjectSummaries(): ProjectSummary[] {
  return readJson<ProjectSummary[]>(LIST_KEY) ?? [];
}

export function removeLocalProject(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(projectKey(id));
    const list = listLocalProjectSummaries().filter((item) => item.id !== id);
    writeJson(LIST_KEY, list);
  } catch {
    // Ignore.
  }
}
