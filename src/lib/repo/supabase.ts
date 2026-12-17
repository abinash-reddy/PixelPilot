import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AssetRecord, DesignSystemRecord, Project, ProjectSummary, PromptRecord, RunRecord, ScreenRecord, ScreenVersion,
} from "@/lib/types";
import type { UxPlan } from "@/lib/schemas/design";
import { RepoError, type Repo, type ScreenInput, type ScreenPatch } from "./types";

export const ASSET_BUCKET = "design-assets";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const toProject = (r: Row): Project => ({
  id: r.id, userId: r.user_id, name: r.name, appType: r.app_type, platform: r.platform, status: r.status,
  requirements: r.requirements ?? null, critique: r.critique ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
});
const toPrompt = (r: Row): PromptRecord => ({
  id: r.id, projectId: r.project_id, kind: r.kind, content: r.content, screenId: r.screen_id, createdAt: r.created_at,
});
const toScreen = (r: Row): ScreenRecord => ({
  id: r.id, projectId: r.project_id, slug: r.slug, name: r.name, screenType: r.screen_type, position: r.position,
  wireframeSpec: r.wireframe_spec ?? null, spec: r.spec ?? null, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
});
const toVersion = (r: Row): ScreenVersion => ({
  id: r.id, screenId: r.screen_id, projectId: r.project_id, version: r.version, name: r.name, spec: r.spec,
  wireframeSpec: r.wireframe_spec ?? null, label: r.label, source: r.source, createdAt: r.created_at,
});
const toDesignSystem = (r: Row): DesignSystemRecord => ({
  id: r.id, projectId: r.project_id, version: r.version, tokens: r.tokens, label: r.label, isCurrent: r.is_current, createdAt: r.created_at,
});
const toAsset = (r: Row): AssetRecord => ({
  id: r.id, projectId: r.project_id, prompt: r.prompt, promptHash: r.prompt_hash, aspectRatio: r.aspect_ratio,
  storagePath: r.storage_path, mimeType: r.mime_type, status: r.status, error: r.error, model: r.model, updatedAt: r.updated_at,
});
const toRun = (r: Row): RunRecord => ({
  id: r.id, projectId: r.project_id, kind: r.kind, status: r.status, stages: r.stages ?? [], failedStage: r.failed_stage,
  error: r.error, model: r.model, startedAt: r.started_at, finishedAt: r.finished_at,
});

function fail(error: { message: string; code?: string } | null, what: string): never {
  const code = error?.code;
  // 42501 = RLS violation, PGRST116 = no rows for .single()
  if (code === "42501") throw new RepoError(`${what}: not allowed`, "forbidden");
  if (code === "PGRST116") throw new RepoError(`${what}: not found`, "not_found");
  if (code === "23505") throw new RepoError(`${what}: already exists`, "conflict");
  throw new RepoError(`${what}: ${error?.message ?? "unknown database error"}`);
}

export class SupabaseRepo implements Repo {
  constructor(
    private readonly db: SupabaseClient,
    readonly userId: string,
  ) {}

  async listProjects(): Promise<ProjectSummary[]> {
    const { data, error } = await this.db
      .from("projects")
      .select("id,name,app_type,platform,status,created_at,updated_at,screens(count),prompts(content,kind,created_at)")
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) fail(error, "list projects");
    return (data ?? []).map((r: Row) => ({
      id: r.id, name: r.name, appType: r.app_type, platform: r.platform, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
      screenCount: r.screens?.[0]?.count ?? 0,
      prompt:
        (r.prompts as Row[] | undefined)
          ?.filter((p) => p.kind === "initial")
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0]?.content ?? null,
    }));
  }

  async createProject(input: { name: string; platform?: Project["platform"] }): Promise<Project> {
    const { data, error } = await this.db
      .from("projects")
      .insert({ name: input.name, platform: input.platform ?? "mobile", user_id: this.userId })
      .select()
      .single();
    if (error) fail(error, "create project");
    return toProject(data);
  }

  async getProject(id: string): Promise<Project | null> {
    const { data, error } = await this.db.from("projects").select().eq("id", id).maybeSingle();
    if (error) fail(error, "get project");
    return data ? toProject(data) : null;
  }

  async updateProject(id: string, patch: Parameters<Repo["updateProject"]>[1]): Promise<Project> {
    const row: Row = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.appType !== undefined) row.app_type = patch.appType;
    if (patch.platform !== undefined) row.platform = patch.platform;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.requirements !== undefined) row.requirements = patch.requirements;
    if (patch.critique !== undefined) row.critique = patch.critique;
    const { data, error } = await this.db.from("projects").update(row).eq("id", id).select().single();
    if (error) fail(error, "update project");
    return toProject(data);
  }

  async deleteProject(id: string): Promise<void> {
    const assets = await this.listAssets(id);
    const { error, count } = await this.db.from("projects").delete({ count: "exact" }).eq("id", id);
    if (error) fail(error, "delete project");
    if (!count) throw new RepoError("delete project: not found", "not_found");
    await this.removeAssetFiles(assets.map((a) => a.storagePath).filter((p): p is string => Boolean(p)));
  }

  async addPrompt(input: Parameters<Repo["addPrompt"]>[0]): Promise<PromptRecord> {
    const { data, error } = await this.db
      .from("prompts")
      .insert({ project_id: input.projectId, kind: input.kind, content: input.content, screen_id: input.screenId ?? null, user_id: this.userId })
      .select()
      .single();
    if (error) fail(error, "add prompt");
    return toPrompt(data);
  }

  async listPrompts(projectId: string): Promise<PromptRecord[]> {
    const { data, error } = await this.db.from("prompts").select().eq("project_id", projectId).order("created_at", { ascending: true }).limit(200);
    if (error) fail(error, "list prompts");
    return (data ?? []).map(toPrompt);
  }

  async saveUxPlan(projectId: string, plan: UxPlan): Promise<void> {
    const { sitemap, ...rest } = plan;
    const { error } = await this.db
      .from("ux_plans")
      .upsert({ project_id: projectId, user_id: this.userId, plan: rest, sitemap }, { onConflict: "project_id" });
    if (error) fail(error, "save ux plan");
  }

  async getUxPlan(projectId: string): Promise<UxPlan | null> {
    const { data, error } = await this.db.from("ux_plans").select("plan,sitemap").eq("project_id", projectId).maybeSingle();
    if (error) fail(error, "get ux plan");
    return data ? ({ ...(data.plan as object), sitemap: data.sitemap } as UxPlan) : null;
  }

  async saveDesignSystem(projectId: string, tokens: DesignSystemRecord["tokens"], label?: string, coalesceMs?: number): Promise<DesignSystemRecord> {
    if (coalesceMs) {
      const current = await this.getDesignSystem(projectId);
      if (current && current.label === (label ?? null) && Date.now() - new Date(current.createdAt).getTime() < coalesceMs) {
        const { data, error } = await this.db.from("design_systems").update({ tokens }).eq("id", current.id).select().single();
        if (error) fail(error, "update design system");
        return toDesignSystem(data);
      }
    }
    const { data: latest, error: latestError } = await this.db
      .from("design_systems").select("version").eq("project_id", projectId).order("version", { ascending: false }).limit(1);
    if (latestError) fail(latestError, "read design system version");
    const version = (latest?.[0]?.version ?? 0) + 1;
    const { error: demoteError } = await this.db.from("design_systems").update({ is_current: false }).eq("project_id", projectId).eq("is_current", true);
    if (demoteError) fail(demoteError, "archive design system");
    const { data, error } = await this.db
      .from("design_systems")
      .insert({ project_id: projectId, user_id: this.userId, version, tokens, label: label ?? null, is_current: true })
      .select()
      .single();
    if (error) fail(error, "save design system");
    return toDesignSystem(data);
  }

  async getDesignSystem(projectId: string): Promise<DesignSystemRecord | null> {
    const { data, error } = await this.db.from("design_systems").select().eq("project_id", projectId).eq("is_current", true).maybeSingle();
    if (error) fail(error, "get design system");
    return data ? toDesignSystem(data) : null;
  }

  async listDesignSystems(projectId: string): Promise<DesignSystemRecord[]> {
    const { data, error } = await this.db.from("design_systems").select().eq("project_id", projectId).order("version", { ascending: false }).limit(50);
    if (error) fail(error, "list design systems");
    return (data ?? []).map(toDesignSystem);
  }

  async listScreens(projectId: string): Promise<ScreenRecord[]> {
    const { data, error } = await this.db.from("screens").select().eq("project_id", projectId).order("position", { ascending: true }).order("created_at", { ascending: true });
    if (error) fail(error, "list screens");
    return (data ?? []).map(toScreen);
  }

  async getScreen(id: string): Promise<ScreenRecord | null> {
    const { data, error } = await this.db.from("screens").select().eq("id", id).maybeSingle();
    if (error) fail(error, "get screen");
    return data ? toScreen(data) : null;
  }

  async createScreen(projectId: string, input: ScreenInput): Promise<ScreenRecord> {
    const { data, error } = await this.db
      .from("screens")
      .insert({
        project_id: projectId, user_id: this.userId, slug: input.slug, name: input.name, screen_type: input.screenType,
        position: input.position, wireframe_spec: input.wireframeSpec ?? null, spec: input.spec ?? null, status: input.status,
      })
      .select()
      .single();
    if (error) fail(error, "create screen");
    return toScreen(data);
  }

  async updateScreen(id: string, patch: ScreenPatch): Promise<ScreenRecord> {
    const row: Row = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.slug !== undefined) row.slug = patch.slug;
    if (patch.screenType !== undefined) row.screen_type = patch.screenType;
    if (patch.position !== undefined) row.position = patch.position;
    if (patch.wireframeSpec !== undefined) row.wireframe_spec = patch.wireframeSpec;
    if (patch.spec !== undefined) row.spec = patch.spec;
    if (patch.status !== undefined) row.status = patch.status;
    const { data, error } = await this.db.from("screens").update(row).eq("id", id).select().single();
    if (error) fail(error, "update screen");
    return toScreen(data);
  }

  async deleteScreen(id: string): Promise<void> {
    const { error, count } = await this.db.from("screens").delete({ count: "exact" }).eq("id", id);
    if (error) fail(error, "delete screen");
    if (!count) throw new RepoError("delete screen: not found", "not_found");
  }

  async addScreenVersion(screen: ScreenRecord, source: ScreenVersion["source"], label?: string): Promise<ScreenVersion> {
    if (!screen.spec) throw new RepoError("cannot version a screen without a spec", "conflict");
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: latest, error: latestError } = await this.db
        .from("screen_versions").select("version").eq("screen_id", screen.id).order("version", { ascending: false }).limit(1);
      if (latestError) fail(latestError, "read screen version");
      const { data, error } = await this.db
        .from("screen_versions")
        .insert({
          screen_id: screen.id, project_id: screen.projectId, user_id: this.userId, version: (latest?.[0]?.version ?? 0) + 1,
          name: screen.name, spec: screen.spec, wireframe_spec: screen.wireframeSpec, label: label?.slice(0, 200) ?? null, source,
        })
        .select()
        .single();
      if (!error) return toVersion(data);
      if (error.code !== "23505") fail(error, "add screen version"); // retry on concurrent version number
    }
    throw new RepoError("add screen version: could not allocate a version number", "conflict");
  }

  async saveEditVersion(screen: ScreenRecord, windowMs = 5 * 60_000): Promise<ScreenVersion> {
    if (!screen.spec) throw new RepoError("cannot version a screen without a spec", "conflict");
    const { data: latest, error } = await this.db
      .from("screen_versions").select().eq("screen_id", screen.id).order("version", { ascending: false }).limit(1);
    if (error) fail(error, "read screen version");
    const last = latest?.[0];
    if (last && last.source === "edit" && Date.now() - new Date(last.created_at).getTime() < windowMs) {
      const { data, error: updateError } = await this.db
        .from("screen_versions").update({ spec: screen.spec, name: screen.name }).eq("id", last.id).select().single();
      if (updateError) fail(updateError, "update screen version");
      return toVersion(data);
    }
    return this.addScreenVersion(screen, "edit", "Manual edit");
  }

  async listScreenVersions(screenId: string): Promise<ScreenVersion[]> {
    const { data, error } = await this.db.from("screen_versions").select().eq("screen_id", screenId).order("version", { ascending: false }).limit(50);
    if (error) fail(error, "list screen versions");
    return (data ?? []).map(toVersion);
  }

  async getScreenVersion(id: string): Promise<ScreenVersion | null> {
    const { data, error } = await this.db.from("screen_versions").select().eq("id", id).maybeSingle();
    if (error) fail(error, "get screen version");
    return data ? toVersion(data) : null;
  }

  async listAssets(projectId: string): Promise<AssetRecord[]> {
    const { data, error } = await this.db.from("design_assets").select().eq("project_id", projectId).limit(500);
    if (error) fail(error, "list assets");
    return (data ?? []).map(toAsset);
  }

  async getAsset(id: string): Promise<AssetRecord | null> {
    const { data, error } = await this.db.from("design_assets").select().eq("id", id).maybeSingle();
    if (error) fail(error, "get asset");
    return data ? toAsset(data) : null;
  }

  async findAsset(projectId: string, promptHash: string): Promise<AssetRecord | null> {
    const { data, error } = await this.db.from("design_assets").select().eq("project_id", projectId).eq("prompt_hash", promptHash).maybeSingle();
    if (error) fail(error, "find asset");
    return data ? toAsset(data) : null;
  }

  async upsertAsset(input: Parameters<Repo["upsertAsset"]>[0]): Promise<AssetRecord> {
    const row: Row = {
      project_id: input.projectId, user_id: this.userId, prompt: input.prompt, prompt_hash: input.promptHash,
      aspect_ratio: input.aspectRatio, status: input.status, error: input.error ?? null,
    };
    if (input.storagePath !== undefined) row.storage_path = input.storagePath;
    if (input.mimeType !== undefined) row.mime_type = input.mimeType;
    if (input.model !== undefined) row.model = input.model;
    const { data, error } = await this.db.from("design_assets").upsert(row, { onConflict: "project_id,prompt_hash" }).select().single();
    if (error) fail(error, "save asset");
    return toAsset(data);
  }

  async uploadAssetFile(path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
    const { error } = await this.db.storage.from(ASSET_BUCKET).upload(path, bytes, { contentType: mimeType, upsert: true });
    if (error) throw new RepoError(`upload asset: ${error.message}`, "storage");
  }

  async downloadAssetFile(path: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
    const { data, error } = await this.db.storage.from(ASSET_BUCKET).download(path);
    if (error || !data) throw new RepoError(`download asset: ${error?.message ?? "missing"}`, "storage");
    return { bytes: new Uint8Array(await data.arrayBuffer()), mimeType: data.type || "image/jpeg" };
  }

  async removeAssetFiles(paths: string[]): Promise<void> {
    if (!paths.length) return;
    const { error } = await this.db.storage.from(ASSET_BUCKET).remove(paths);
    if (error) throw new RepoError(`remove assets: ${error.message}`, "storage");
  }

  async createRun(input: Parameters<Repo["createRun"]>[0]): Promise<RunRecord> {
    const { data, error } = await this.db
      .from("generation_runs")
      .insert({ project_id: input.projectId, user_id: this.userId, kind: input.kind, model: input.model ?? null })
      .select()
      .single();
    if (error) fail(error, "create run");
    return toRun(data);
  }

  async updateRun(id: string, patch: Parameters<Repo["updateRun"]>[1]): Promise<void> {
    const row: Row = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.stages !== undefined) row.stages = patch.stages;
    if (patch.failedStage !== undefined) row.failed_stage = patch.failedStage;
    if (patch.error !== undefined) row.error = patch.error;
    if (patch.finished) row.finished_at = new Date().toISOString();
    const { error } = await this.db.from("generation_runs").update(row).eq("id", id);
    if (error) fail(error, "update run");
  }

  async listRuns(projectId: string, limit = 20): Promise<RunRecord[]> {
    const { data, error } = await this.db.from("generation_runs").select().eq("project_id", projectId).order("started_at", { ascending: false }).limit(limit);
    if (error) fail(error, "list runs");
    return (data ?? []).map(toRun);
  }

  async countRunsSince(sinceIso: string): Promise<number> {
    const { count, error } = await this.db
      .from("generation_runs").select("id", { count: "exact", head: true }).eq("user_id", this.userId).gte("started_at", sinceIso);
    if (error) fail(error, "count runs");
    return count ?? 0;
  }
}
