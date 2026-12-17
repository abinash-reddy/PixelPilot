import type { Critique, DesignTokens, Platform, Requirements, ScreenSpec, UxPlan } from "@/lib/schemas/design";

export type ProjectStatus = "draft" | "generating" | "ready" | "failed";
export type ScreenStatus = "planned" | "wireframe" | "ready" | "failed";
export type PromptKind = "initial" | "refine" | "regenerate" | "add_screen";
export type VersionSource = "generate" | "refine" | "regenerate" | "edit" | "restore" | "duplicate";
export type RunKind = "generate" | "refine" | "regenerate" | "add_screen" | "critique" | "image";
export type RunStatus = "running" | "succeeded" | "failed" | "cancelled";

export interface Project {
  id: string;
  userId: string;
  name: string;
  appType: string | null;
  platform: Platform;
  status: ProjectStatus;
  requirements: Requirements | null;
  critique: Critique | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary extends Pick<Project, "id" | "name" | "appType" | "platform" | "status" | "createdAt" | "updatedAt"> {
  screenCount: number;
  prompt: string | null;
}

export interface PromptRecord {
  id: string;
  projectId: string;
  kind: PromptKind;
  content: string;
  screenId: string | null;
  createdAt: string;
}

export interface ScreenRecord {
  id: string;
  projectId: string;
  slug: string;
  name: string;
  screenType: string;
  position: number;
  wireframeSpec: ScreenSpec | null;
  spec: ScreenSpec | null;
  status: ScreenStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ScreenVersion {
  id: string;
  screenId: string;
  projectId: string;
  version: number;
  name: string;
  spec: ScreenSpec;
  wireframeSpec: ScreenSpec | null;
  label: string | null;
  source: VersionSource;
  createdAt: string;
}

export interface DesignSystemRecord {
  id: string;
  projectId: string;
  version: number;
  tokens: DesignTokens;
  label: string | null;
  isCurrent: boolean;
  createdAt: string;
}

export interface AssetRecord {
  id: string;
  projectId: string;
  prompt: string;
  promptHash: string;
  aspectRatio: string;
  storagePath: string | null;
  mimeType: string | null;
  status: "pending" | "ready" | "failed";
  error: string | null;
  model: string | null;
  updatedAt: string;
}

export interface StageState {
  stage: string;
  status: "running" | "done" | "failed" | "skipped";
  detail?: string;
  ms?: number;
}

export interface RunRecord {
  id: string;
  projectId: string;
  kind: RunKind;
  status: RunStatus;
  stages: StageState[];
  failedStage: string | null;
  error: string | null;
  model: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** Everything the studio needs for one project. */
export interface ProjectBundle {
  project: Project;
  prompts: PromptRecord[];
  uxPlan: UxPlan | null;
  designSystem: DesignSystemRecord | null;
  screens: ScreenRecord[];
  assets: AssetRecord[];
  runs: RunRecord[];
}

/** Events streamed (NDJSON) from long-running generation endpoints. */
export type PipelineEvent =
  | { type: "stage"; stage: string; label: string; status: StageState["status"]; detail?: string; done?: number; total?: number }
  | { type: "project"; project: Project }
  | { type: "uxPlan"; uxPlan: UxPlan }
  | { type: "designSystem"; designSystem: DesignSystemRecord }
  | { type: "screen"; screen: ScreenRecord }
  | { type: "screenRemoved"; screenId: string }
  | { type: "summary"; message: string }
  | { type: "error"; stage: string; code: string; message: string; retryable: boolean }
  | { type: "done"; status: RunStatus };
