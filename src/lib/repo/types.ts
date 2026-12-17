import type { Critique, DesignTokens, Platform, Requirements, ScreenSpec, UxPlan } from "@/lib/schemas/design";
import type {
  AssetRecord, DesignSystemRecord, Project, ProjectStatus, ProjectSummary, PromptKind, PromptRecord, RunKind, RunRecord,
  RunStatus, ScreenRecord, ScreenStatus, ScreenVersion, StageState, VersionSource,
} from "@/lib/types";

export class RepoError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "conflict" | "forbidden" | "storage" | "database" = "database",
  ) {
    super(message);
    this.name = "RepoError";
  }
}

export interface ScreenInput {
  slug: string;
  name: string;
  screenType: string;
  position: number;
  wireframeSpec?: ScreenSpec | null;
  spec?: ScreenSpec | null;
  status: ScreenStatus;
}

export type ScreenPatch = Partial<Pick<ScreenRecord, "name" | "screenType" | "position" | "wireframeSpec" | "spec" | "status" | "slug">>;

/**
 * Persistence boundary. The Supabase implementation runs every query with the
 * signed-in user's JWT, so Row Level Security is the enforcement layer; the
 * in-memory implementation exists for unit tests of the pipelines.
 */
export interface Repo {
  readonly userId: string;

  listProjects(): Promise<ProjectSummary[]>;
  createProject(input: { name: string; platform?: Platform }): Promise<Project>;
  getProject(id: string): Promise<Project | null>;
  updateProject(
    id: string,
    patch: Partial<{ name: string; appType: string | null; platform: Platform; status: ProjectStatus; requirements: Requirements | null; critique: Critique | null }>,
  ): Promise<Project>;
  deleteProject(id: string): Promise<void>;

  addPrompt(input: { projectId: string; kind: PromptKind; content: string; screenId?: string | null }): Promise<PromptRecord>;
  listPrompts(projectId: string): Promise<PromptRecord[]>;

  saveUxPlan(projectId: string, plan: UxPlan): Promise<void>;
  getUxPlan(projectId: string): Promise<UxPlan | null>;

  /**
   * Stores a new version and marks it current. With `coalesceMs`, a save that follows a
   * same-labelled current version within that window updates it in place (slider drags, colour pickers).
   */
  saveDesignSystem(projectId: string, tokens: DesignTokens, label?: string, coalesceMs?: number): Promise<DesignSystemRecord>;
  getDesignSystem(projectId: string): Promise<DesignSystemRecord | null>;
  listDesignSystems(projectId: string): Promise<DesignSystemRecord[]>;

  listScreens(projectId: string): Promise<ScreenRecord[]>;
  getScreen(id: string): Promise<ScreenRecord | null>;
  createScreen(projectId: string, input: ScreenInput): Promise<ScreenRecord>;
  updateScreen(id: string, patch: ScreenPatch): Promise<ScreenRecord>;
  deleteScreen(id: string): Promise<void>;

  addScreenVersion(screen: ScreenRecord, source: VersionSource, label?: string): Promise<ScreenVersion>;
  /** Manual edits made within `windowMs` of each other collapse into one "edit" version instead of flooding history. */
  saveEditVersion(screen: ScreenRecord, windowMs?: number): Promise<ScreenVersion>;
  listScreenVersions(screenId: string): Promise<ScreenVersion[]>;
  getScreenVersion(id: string): Promise<ScreenVersion | null>;

  listAssets(projectId: string): Promise<AssetRecord[]>;
  getAsset(id: string): Promise<AssetRecord | null>;
  findAsset(projectId: string, promptHash: string): Promise<AssetRecord | null>;
  upsertAsset(input: {
    projectId: string; prompt: string; promptHash: string; aspectRatio: string; status: AssetRecord["status"];
    storagePath?: string | null; mimeType?: string | null; error?: string | null; model?: string | null;
  }): Promise<AssetRecord>;
  uploadAssetFile(path: string, bytes: Uint8Array, mimeType: string): Promise<void>;
  downloadAssetFile(path: string): Promise<{ bytes: Uint8Array; mimeType: string }>;
  removeAssetFiles(paths: string[]): Promise<void>;

  createRun(input: { projectId: string; kind: RunKind; model?: string }): Promise<RunRecord>;
  updateRun(id: string, patch: Partial<{ status: RunStatus; stages: StageState[]; failedStage: string | null; error: string | null; finished: boolean }>): Promise<void>;
  listRuns(projectId: string, limit?: number): Promise<RunRecord[]>;
  /** Number of runs this user started since the given instant (durable rate limiting). */
  countRunsSince(sinceIso: string): Promise<number>;
}
