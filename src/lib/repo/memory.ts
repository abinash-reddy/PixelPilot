import type {
  AssetRecord, DesignSystemRecord, Project, ProjectSummary, PromptRecord, RunRecord, ScreenRecord, ScreenVersion,
} from "@/lib/types";
import type { UxPlan } from "@/lib/schemas/design";
import { RepoError, type Repo, type ScreenInput, type ScreenPatch } from "./types";

/** Shared backing store so several MemoryRepo instances (different users) can be tested for isolation. */
export class MemoryStore {
  projects = new Map<string, Project>();
  prompts: PromptRecord[] = [];
  uxPlans = new Map<string, UxPlan>();
  designSystems: DesignSystemRecord[] = [];
  screens = new Map<string, ScreenRecord>();
  versions: ScreenVersion[] = [];
  assets = new Map<string, AssetRecord>();
  files = new Map<string, { bytes: Uint8Array; mimeType: string }>();
  runs = new Map<string, RunRecord & { userId: string }>();
  private counter = 0;
  private clock = Date.now();

  id(): string {
    this.counter += 1;
    return `00000000-0000-4000-8000-${this.counter.toString(16).padStart(12, "0")}`;
  }

  /** Monotonic timestamps so ordering by time is deterministic in tests. */
  now(): string {
    this.clock += 1;
    return new Date(this.clock).toISOString();
  }
}

const clone = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

/**
 * In-memory Repo used by unit tests of the pipelines. It mirrors the ownership
 * rule of the real schema: a user can only see and touch their own projects.
 */
export class MemoryRepo implements Repo {
  constructor(
    readonly store: MemoryStore,
    readonly userId: string,
  ) {}

  private own(projectId: string): Project {
    const project = this.store.projects.get(projectId);
    if (!project || project.userId !== this.userId) throw new RepoError("project not found", "not_found");
    return project;
  }

  private ownsProject(projectId: string): boolean {
    return this.store.projects.get(projectId)?.userId === this.userId;
  }

  async listProjects(): Promise<ProjectSummary[]> {
    return [...this.store.projects.values()]
      .filter((p) => p.userId === this.userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => ({
        id: p.id, name: p.name, appType: p.appType, platform: p.platform, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt,
        screenCount: [...this.store.screens.values()].filter((s) => s.projectId === p.id).length,
        prompt: this.store.prompts.find((q) => q.projectId === p.id && q.kind === "initial")?.content ?? null,
      }));
  }

  async createProject(input: { name: string; platform?: Project["platform"] }): Promise<Project> {
    const now = this.store.now();
    const project: Project = {
      id: this.store.id(), userId: this.userId, name: input.name, appType: null, platform: input.platform ?? "mobile",
      status: "draft", requirements: null, critique: null, createdAt: now, updatedAt: now,
    };
    this.store.projects.set(project.id, project);
    return clone(project);
  }

  async getProject(id: string): Promise<Project | null> {
    const project = this.store.projects.get(id);
    return project && project.userId === this.userId ? clone(project) : null;
  }

  async updateProject(id: string, patch: Parameters<Repo["updateProject"]>[1]): Promise<Project> {
    const project = this.own(id);
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(project, clone(defined), { updatedAt: this.store.now() });
    return clone(project);
  }

  async deleteProject(id: string): Promise<void> {
    this.own(id);
    this.store.projects.delete(id);
    this.store.prompts = this.store.prompts.filter((p) => p.projectId !== id);
    this.store.uxPlans.delete(id);
    this.store.designSystems = this.store.designSystems.filter((d) => d.projectId !== id);
    for (const [key, screen] of this.store.screens) if (screen.projectId === id) this.store.screens.delete(key);
    this.store.versions = this.store.versions.filter((v) => v.projectId !== id);
    for (const [key, asset] of this.store.assets) {
      if (asset.projectId !== id) continue;
      if (asset.storagePath) this.store.files.delete(asset.storagePath);
      this.store.assets.delete(key);
    }
    for (const [key, run] of this.store.runs) if (run.projectId === id) this.store.runs.delete(key);
  }

  async addPrompt(input: Parameters<Repo["addPrompt"]>[0]): Promise<PromptRecord> {
    this.own(input.projectId);
    const prompt: PromptRecord = {
      id: this.store.id(), projectId: input.projectId, kind: input.kind, content: input.content, screenId: input.screenId ?? null, createdAt: this.store.now(),
    };
    this.store.prompts.push(prompt);
    return clone(prompt);
  }

  async listPrompts(projectId: string): Promise<PromptRecord[]> {
    if (!this.ownsProject(projectId)) return [];
    return clone(this.store.prompts.filter((p) => p.projectId === projectId));
  }

  async saveUxPlan(projectId: string, plan: UxPlan): Promise<void> {
    this.own(projectId);
    this.store.uxPlans.set(projectId, clone(plan));
  }

  async getUxPlan(projectId: string): Promise<UxPlan | null> {
    return this.ownsProject(projectId) ? clone(this.store.uxPlans.get(projectId) ?? null) : null;
  }

  async saveDesignSystem(projectId: string, tokens: DesignSystemRecord["tokens"], label?: string, coalesceMs?: number): Promise<DesignSystemRecord> {
    this.own(projectId);
    const current = this.store.designSystems.find((d) => d.projectId === projectId && d.isCurrent);
    if (coalesceMs && current && current.label === (label ?? null) && new Date(this.store.now()).getTime() - new Date(current.createdAt).getTime() < coalesceMs) {
      current.tokens = clone(tokens);
      return clone(current);
    }
    const existing = this.store.designSystems.filter((d) => d.projectId === projectId);
    existing.forEach((d) => (d.isCurrent = false));
    const record: DesignSystemRecord = {
      id: this.store.id(), projectId, version: existing.length + 1, tokens: clone(tokens), label: label ?? null, isCurrent: true, createdAt: this.store.now(),
    };
    this.store.designSystems.push(record);
    return clone(record);
  }

  async getDesignSystem(projectId: string): Promise<DesignSystemRecord | null> {
    if (!this.ownsProject(projectId)) return null;
    return clone(this.store.designSystems.find((d) => d.projectId === projectId && d.isCurrent) ?? null);
  }

  async listDesignSystems(projectId: string): Promise<DesignSystemRecord[]> {
    if (!this.ownsProject(projectId)) return [];
    return clone(this.store.designSystems.filter((d) => d.projectId === projectId).sort((a, b) => b.version - a.version));
  }

  async listScreens(projectId: string): Promise<ScreenRecord[]> {
    if (!this.ownsProject(projectId)) return [];
    return clone(
      [...this.store.screens.values()]
        .filter((s) => s.projectId === projectId)
        .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt)),
    );
  }

  async getScreen(id: string): Promise<ScreenRecord | null> {
    const screen = this.store.screens.get(id);
    return screen && this.ownsProject(screen.projectId) ? clone(screen) : null;
  }

  async createScreen(projectId: string, input: ScreenInput): Promise<ScreenRecord> {
    this.own(projectId);
    const now = this.store.now();
    const screen: ScreenRecord = {
      id: this.store.id(), projectId, slug: input.slug, name: input.name, screenType: input.screenType, position: input.position,
      wireframeSpec: clone(input.wireframeSpec ?? null), spec: clone(input.spec ?? null), status: input.status, createdAt: now, updatedAt: now,
    };
    this.store.screens.set(screen.id, screen);
    return clone(screen);
  }

  async updateScreen(id: string, patch: ScreenPatch): Promise<ScreenRecord> {
    const screen = this.store.screens.get(id);
    if (!screen || !this.ownsProject(screen.projectId)) throw new RepoError("screen not found", "not_found");
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(screen, clone(defined), { updatedAt: this.store.now() });
    return clone(screen);
  }

  async deleteScreen(id: string): Promise<void> {
    const screen = this.store.screens.get(id);
    if (!screen || !this.ownsProject(screen.projectId)) throw new RepoError("screen not found", "not_found");
    this.store.screens.delete(id);
    this.store.versions = this.store.versions.filter((v) => v.screenId !== id);
  }

  async addScreenVersion(screen: ScreenRecord, source: ScreenVersion["source"], label?: string): Promise<ScreenVersion> {
    this.own(screen.projectId);
    if (!screen.spec) throw new RepoError("cannot version a screen without a spec", "conflict");
    const version: ScreenVersion = {
      id: this.store.id(), screenId: screen.id, projectId: screen.projectId,
      version: this.store.versions.filter((v) => v.screenId === screen.id).length + 1,
      name: screen.name, spec: clone(screen.spec), wireframeSpec: clone(screen.wireframeSpec), label: label ?? null, source, createdAt: this.store.now(),
    };
    this.store.versions.push(version);
    return clone(version);
  }

  async saveEditVersion(screen: ScreenRecord, windowMs = 5 * 60_000): Promise<ScreenVersion> {
    this.own(screen.projectId);
    if (!screen.spec) throw new RepoError("cannot version a screen without a spec", "conflict");
    const last = this.store.versions.filter((v) => v.screenId === screen.id).sort((a, b) => b.version - a.version)[0];
    if (last && last.source === "edit" && new Date(this.store.now()).getTime() - new Date(last.createdAt).getTime() < windowMs) {
      last.spec = clone(screen.spec);
      last.name = screen.name;
      return clone(last);
    }
    return this.addScreenVersion(screen, "edit", "Manual edit");
  }

  async listScreenVersions(screenId: string): Promise<ScreenVersion[]> {
    return clone(
      this.store.versions.filter((v) => v.screenId === screenId && this.ownsProject(v.projectId)).sort((a, b) => b.version - a.version),
    );
  }

  async getScreenVersion(id: string): Promise<ScreenVersion | null> {
    const version = this.store.versions.find((v) => v.id === id);
    return version && this.ownsProject(version.projectId) ? clone(version) : null;
  }

  async listAssets(projectId: string): Promise<AssetRecord[]> {
    if (!this.ownsProject(projectId)) return [];
    return clone([...this.store.assets.values()].filter((a) => a.projectId === projectId));
  }

  async getAsset(id: string): Promise<AssetRecord | null> {
    const asset = [...this.store.assets.values()].find((a) => a.id === id);
    return asset && this.ownsProject(asset.projectId) ? clone(asset) : null;
  }

  async findAsset(projectId: string, promptHash: string): Promise<AssetRecord | null> {
    if (!this.ownsProject(projectId)) return null;
    return clone(this.store.assets.get(`${projectId}:${promptHash}`) ?? null);
  }

  async upsertAsset(input: Parameters<Repo["upsertAsset"]>[0]): Promise<AssetRecord> {
    this.own(input.projectId);
    const key = `${input.projectId}:${input.promptHash}`;
    const existing = this.store.assets.get(key);
    const asset: AssetRecord = {
      id: existing?.id ?? this.store.id(), projectId: input.projectId, prompt: input.prompt, promptHash: input.promptHash,
      aspectRatio: input.aspectRatio, status: input.status,
      storagePath: input.storagePath !== undefined ? input.storagePath : (existing?.storagePath ?? null),
      mimeType: input.mimeType !== undefined ? input.mimeType : (existing?.mimeType ?? null),
      model: input.model !== undefined ? input.model : (existing?.model ?? null),
      error: input.error ?? null, updatedAt: this.store.now(),
    };
    this.store.assets.set(key, asset);
    return clone(asset);
  }

  async uploadAssetFile(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    if (path.split("/")[0] !== this.userId) throw new RepoError("upload asset: not allowed", "storage");
    this.store.files.set(path, { bytes, mimeType });
  }

  async downloadAssetFile(path: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
    const file = this.store.files.get(path);
    if (!file || path.split("/")[0] !== this.userId) throw new RepoError("download asset: missing", "storage");
    return file;
  }

  async removeAssetFiles(paths: string[]): Promise<void> {
    paths.filter((p) => p.split("/")[0] === this.userId).forEach((p) => this.store.files.delete(p));
  }

  async createRun(input: Parameters<Repo["createRun"]>[0]): Promise<RunRecord> {
    this.own(input.projectId);
    const run: RunRecord & { userId: string } = {
      id: this.store.id(), userId: this.userId, projectId: input.projectId, kind: input.kind, status: "running", stages: [],
      failedStage: null, error: null, model: input.model ?? null, startedAt: this.store.now(), finishedAt: null,
    };
    this.store.runs.set(run.id, run);
    return clone(run);
  }

  async updateRun(id: string, patch: Parameters<Repo["updateRun"]>[1]): Promise<void> {
    const run = this.store.runs.get(id);
    if (!run || run.userId !== this.userId) return;
    if (patch.status !== undefined) run.status = patch.status;
    if (patch.stages !== undefined) run.stages = clone(patch.stages);
    if (patch.failedStage !== undefined) run.failedStage = patch.failedStage;
    if (patch.error !== undefined) run.error = patch.error;
    if (patch.finished) run.finishedAt = this.store.now();
  }

  async listRuns(projectId: string, limit = 20): Promise<RunRecord[]> {
    if (!this.ownsProject(projectId)) return [];
    return clone(
      [...this.store.runs.values()].filter((r) => r.projectId === projectId).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, limit),
    );
  }

  async countRunsSince(sinceIso: string): Promise<number> {
    return [...this.store.runs.values()].filter((r) => r.userId === this.userId && r.startedAt >= sinceIso).length;
  }
}
