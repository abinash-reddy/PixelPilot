import { GeminiError, classifyGeminiError } from "@/lib/gemini/errors";
import type { GeminiService } from "@/lib/gemini/service";
import { hashPrompt } from "@/lib/hash";
import { createLogger } from "@/lib/logger";
import type { Repo } from "@/lib/repo/types";
import { slugify, type DesignTokens, type Requirements, type ScreenSpec, type SitemapNode, type UxPlan } from "@/lib/schemas/design";
import type { AssetRecord, PipelineEvent, RunKind, RunRecord, RunStatus, ScreenRecord, StageState } from "@/lib/types";

const log = createLogger("pipeline");

export const STAGE_LABELS: Record<string, string> = {
  analyze: "Requirement analyzer",
  "ux-plan": "UX planner",
  "design-system": "Design system",
  wireframes: "Wireframes",
  hifi: "High-fidelity UI",
  critique: "Design critic",
  "refine-plan": "Refinement plan",
  screens: "Screens",
};

export const GENERATION_STAGES = ["analyze", "ux-plan", "design-system", "wireframes", "hifi", "critique"] as const;

export interface PipelineContext {
  repo: Repo;
  gemini: GeminiService;
  projectId: string;
  signal?: AbortSignal;
  emit?: (event: PipelineEvent) => void;
  /** Parallel model calls for per-screen stages. */
  concurrency?: number;
}

export class PipelineError extends Error {
  constructor(
    readonly stage: string,
    readonly cause: GeminiError | Error,
  ) {
    super(`${stage}: ${cause.message}`);
    this.name = "PipelineError";
  }
  get code(): string {
    return this.cause instanceof GeminiError ? this.cause.code : "internal";
  }
  get userMessage(): string {
    if (this.cause instanceof GeminiError) return this.cause.userMessage;
    // Repository errors may carry database detail; plain errors raised by the pipeline are written for users.
    return this.cause.name === "RepoError" ? "Something went wrong while saving the design. Retry this stage." : this.cause.message;
  }
  get retryable(): boolean {
    return !(this.cause instanceof GeminiError) || !["auth", "not_configured", "aborted"].includes(this.cause.code);
  }
}

/** Tracks stage state, streams it to the client and persists it on the run row. */
class RunTracker {
  private stages: StageState[] = [];
  private started = new Map<string, number>();

  constructor(
    private readonly ctx: PipelineContext,
    private readonly run: RunRecord,
  ) {}

  emit(event: PipelineEvent) {
    try {
      this.ctx.emit?.(event);
    } catch (error) {
      log.warn("emit failed", { error: String(error) });
    }
  }

  private async set(stage: string, status: StageState["status"], detail?: string, progress?: { done: number; total: number }) {
    const ms = this.started.has(stage) ? Date.now() - (this.started.get(stage) as number) : undefined;
    const next: StageState = { stage, status, detail, ms };
    const index = this.stages.findIndex((s) => s.stage === stage);
    if (index >= 0) this.stages[index] = next;
    else this.stages.push(next);
    this.emit({ type: "stage", stage, label: STAGE_LABELS[stage] ?? stage, status, detail, ...progress });
    if (status !== "running" || !progress) await this.ctx.repo.updateRun(this.run.id, { stages: this.stages }).catch(() => undefined);
  }

  /** Run one stage; `skip` short-circuits when the stage's output already exists (resume). */
  async stage<T>(stage: string, work: (progress: (done: number, total: number, detail?: string) => void) => Promise<T>): Promise<T> {
    if (this.ctx.signal?.aborted) throw new PipelineError(stage, new GeminiError("aborted"));
    this.started.set(stage, Date.now());
    await this.set(stage, "running");
    try {
      const result = await work((done, total, detail) => void this.set(stage, "running", detail, { done, total }));
      await this.set(stage, "done");
      return result;
    } catch (error) {
      const cause = error instanceof PipelineError ? error.cause : error instanceof Error ? error : new Error(String(error));
      await this.set(stage, "failed", cause instanceof GeminiError ? cause.userMessage : cause.message);
      throw new PipelineError(stage, cause);
    }
  }

  async skip(stage: string, detail = "Already complete") {
    await this.set(stage, "skipped", detail);
  }

  async finish(status: RunStatus, error?: PipelineError) {
    await this.ctx.repo
      .updateRun(this.run.id, { status, stages: this.stages, failedStage: error?.stage ?? null, error: error ? `${error.code}: ${error.cause.message}`.slice(0, 500) : null, finished: true })
      .catch((e) => log.error("could not finalise run", { error: String(e) }));
    if (error) this.emit({ type: "error", stage: error.stage, code: error.code, message: error.userMessage, retryable: error.retryable });
    this.emit({ type: "done", status });
  }
}

async function withRun<T>(
  ctx: PipelineContext,
  kind: RunKind,
  body: (tracker: RunTracker) => Promise<T>,
  /** Runs after a failure but before the terminal `done` event, so `done` is always the last event of a run. */
  onFailure?: (tracker: RunTracker) => Promise<void>,
): Promise<T> {
  const run = await ctx.repo.createRun({ projectId: ctx.projectId, kind, model: ctx.gemini.config.textModel });
  const tracker = new RunTracker(ctx, run);
  try {
    const result = await body(tracker);
    await tracker.finish("succeeded");
    return result;
  } catch (error) {
    const pipelineError = error instanceof PipelineError ? error : new PipelineError("internal", error instanceof Error ? error : new Error(String(error)));
    const cancelled = pipelineError.code === "aborted";
    log[cancelled ? "info" : "error"]("run ended", { kind, projectId: ctx.projectId, stage: pipelineError.stage, code: pipelineError.code, detail: pipelineError.cause.message.slice(0, 300) });
    await onFailure?.(tracker).catch((e) => log.error("failure hook failed", { error: String(e) }));
    await tracker.finish(cancelled ? "cancelled" : "failed", pipelineError);
    throw pipelineError;
  }
}

/** Run `worker` over `items` with bounded parallelism; collects per-item failures instead of failing fast. */
async function pool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<{ results: R[]; failures: { item: T; error: unknown }[] }> {
  const results: R[] = [];
  const failures: { item: T; error: unknown }[] = [];
  let cursor = 0;
  let fatal = false;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
      while (cursor < items.length && !fatal) {
        const item = items[cursor++];
        try {
          results.push(await worker(item));
        } catch (error) {
          failures.push({ item, error });
          // Stop scheduling more work when the failure will not go away by itself.
          const code = classifyGeminiError(error).code;
          if (["aborted", "quota", "auth", "not_configured", "model_not_found"].includes(code)) fatal = true;
        }
      }
    }),
  );
  return { results, failures };
}

function firstFailure(failures: { item: unknown; error: unknown }[], names: string[]): GeminiError {
  const error = classifyGeminiError(failures[0].error);
  return new GeminiError(error.code, `${failures.length} screen(s) failed (${names.join(", ")}): ${error.detail ?? error.code}`, error.status);
}

// ─────────────────────────────────────────────────────────────────────────────
// Full generation: stages 1–6. Resumable: completed stages are read from the
// database and skipped, so "retry" only repeats the work that failed.
// ─────────────────────────────────────────────────────────────────────────────
export async function runGeneration(ctx: PipelineContext): Promise<void> {
  const { repo, gemini, projectId, signal } = ctx;
  const concurrency = ctx.concurrency ?? 3;
  const project = await repo.getProject(projectId);
  if (!project) throw new PipelineError("analyze", new Error("Project not found"));
  const prompt = (await repo.listPrompts(projectId)).find((p) => p.kind === "initial");
  if (!prompt) throw new PipelineError("analyze", new Error("Project has no prompt"));

  await repo.updateProject(projectId, { status: "generating" });

  await withRun(
    ctx,
    "generate",
    async (run) => {
      // Stage 1 — requirements
      let requirements: Requirements;
      if (project.requirements) {
        requirements = project.requirements;
        await run.skip("analyze");
      } else {
        requirements = await run.stage("analyze", async () => {
          const result = await gemini.analyzeRequirements(prompt.content, { signal });
          const updated = await repo.updateProject(projectId, {
            requirements: result, appType: result.appType, platform: result.platform,
            // Keep a name the user typed; otherwise adopt the generated one.
            name: project.name === "Untitled project" ? result.projectName : project.name,
          });
          run.emit({ type: "project", project: updated });
          return result;
        });
      }

      // Stage 2 — UX plan + sitemap
      let uxPlan = await repo.getUxPlan(projectId);
      if (uxPlan) await run.skip("ux-plan");
      else {
        uxPlan = await run.stage("ux-plan", async () => {
          const result = await gemini.planUx(requirements, { signal });
          await repo.saveUxPlan(projectId, result);
          run.emit({ type: "uxPlan", uxPlan: result });
          return result;
        });
      }
      const plan: UxPlan = uxPlan;

      // Stage 3 — design system
      let designSystem = await repo.getDesignSystem(projectId);
      if (designSystem) await run.skip("design-system");
      else {
        designSystem = await run.stage("design-system", async () => {
          const tokens = await gemini.generateDesignSystem(requirements, plan, { signal });
          const record = await repo.saveDesignSystem(projectId, tokens, "Generated");
          run.emit({ type: "designSystem", designSystem: record });
          return record;
        });
      }
      const tokens: DesignTokens = designSystem.tokens;

      // Make sure there is a row per sitemap screen.
      const existing = new Map((await repo.listScreens(projectId)).map((s) => [s.slug, s]));
      const screens: ScreenRecord[] = [];
      for (const [index, node] of plan.sitemap.entries()) {
        let screen = existing.get(node.slug);
        if (!screen) {
          screen = await repo.createScreen(projectId, { slug: node.slug, name: node.name, screenType: node.screenType, position: index, status: "planned" });
          run.emit({ type: "screen", screen });
        }
        screens.push(screen);
      }
      const nodeFor = (screen: ScreenRecord) => plan.sitemap.find((n) => n.slug === screen.slug) as SitemapNode;

      // Stage 4 — wireframes
      const needWire = screens.filter((s) => !s.wireframeSpec);
      if (!needWire.length) await run.skip("wireframes");
      else {
        await run.stage("wireframes", async (progress) => {
          let done = screens.length - needWire.length;
          progress(done, screens.length);
          const { failures } = await pool(needWire, concurrency, async (screen) => {
            const wireframe = await gemini.generateWireframe({ requirements, uxPlan: plan, node: nodeFor(screen) }, { signal });
            const updated = await repo.updateScreen(screen.id, { wireframeSpec: wireframe, status: "wireframe" });
            screens[screens.findIndex((s) => s.id === screen.id)] = updated;
            run.emit({ type: "screen", screen: updated });
            progress(++done, screens.length, screen.name);
          });
          if (failures.length) throw firstFailure(failures, failures.map((f) => f.item.name));
        });
      }

      // Stage 5 — high fidelity
      const needHiFi = screens.filter((s) => !s.spec);
      if (!needHiFi.length) await run.skip("hifi");
      else {
        await run.stage("hifi", async (progress) => {
          let done = screens.length - needHiFi.length;
          progress(done, screens.length);
          const { failures } = await pool(needHiFi, concurrency, async (screen) => {
            const wireframe = screens.find((s) => s.id === screen.id)?.wireframeSpec as ScreenSpec;
            const spec = await gemini.generateHiFi({ requirements, uxPlan: plan, tokens, wireframe }, { signal });
            const updated = await repo.updateScreen(screen.id, { spec, status: "ready" });
            await repo.addScreenVersion(updated, "generate", "Initial design");
            screens[screens.findIndex((s) => s.id === screen.id)] = updated;
            run.emit({ type: "screen", screen: updated });
            progress(++done, screens.length, screen.name);
          });
          if (failures.length) throw firstFailure(failures, failures.map((f) => f.item.name));
        });
      }

      // Screens are complete at this point; the critic must not turn a usable project into a failed one.
      const ready = await repo.updateProject(projectId, { status: "ready" });
      run.emit({ type: "project", project: ready });

      // Stage 6 — critique
      await run.stage("critique", async () => {
        const critique = await gemini.critique(
          { requirements, uxPlan: plan, tokens, screens: screens.map((s) => s.spec).filter((s): s is ScreenSpec => Boolean(s)) },
          { signal },
        );
        const updated = await repo.updateProject(projectId, { critique });
        run.emit({ type: "project", project: updated });
      });
    },
    // A run that stops early must not leave the project stuck in "generating".
    async (run) => {
      const current = await repo.getProject(projectId);
      if (!current || current.status !== "generating") return;
      const allReady = (await repo.listScreens(projectId)).every((s) => s.spec);
      const updated = await repo.updateProject(projectId, { status: allReady && current.requirements ? "ready" : "failed" });
      run.emit({ type: "project", project: updated });
    },
  );
}

async function loadDesignContext(ctx: PipelineContext, stage: string) {
  const { repo, projectId } = ctx;
  const [project, uxPlan, designSystem] = await Promise.all([repo.getProject(projectId), repo.getUxPlan(projectId), repo.getDesignSystem(projectId)]);
  if (!project) throw new PipelineError(stage, new Error("Project not found"));
  if (!project.requirements || !uxPlan || !designSystem) {
    throw new PipelineError(stage, new Error("Generate the project before refining it"));
  }
  return { project, requirements: project.requirements, uxPlan, designSystem };
}

function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let slug = slugify(base);
  let n = 2;
  while (used.has(slug)) slug = `${slugify(base)}-${n++}`;
  return slug;
}

/** Build one brand-new screen (wireframe → hi-fi) and append it to the project and sitemap. */
async function buildNewScreen(
  ctx: PipelineContext,
  design: { requirements: Requirements; uxPlan: UxPlan; tokens: DesignTokens },
  input: { name: string; purpose: string },
  screens: ScreenRecord[],
): Promise<{ screen: ScreenRecord; uxPlan: UxPlan }> {
  const { repo, gemini, projectId, signal } = ctx;
  const slug = uniqueSlug(input.name, [...screens.map((s) => s.slug), ...design.uxPlan.sitemap.map((s) => s.slug)]);
  const node: SitemapNode = {
    slug, name: input.name, screenType: "generic", purpose: input.purpose, linksTo: [], keyElements: [input.purpose],
  };
  const uxPlan: UxPlan = { ...design.uxPlan, sitemap: [...design.uxPlan.sitemap, node] };
  const wireframe = await gemini.generateWireframe({ requirements: design.requirements, uxPlan, node }, { signal });
  const spec = await gemini.generateHiFi({ requirements: design.requirements, uxPlan, tokens: design.tokens, wireframe }, { signal });
  await repo.saveUxPlan(projectId, uxPlan);
  const screen = await repo.createScreen(projectId, {
    slug, name: input.name, screenType: spec.screenType, position: Math.max(-1, ...screens.map((s) => s.position)) + 1,
    wireframeSpec: wireframe, spec, status: "ready",
  });
  await repo.addScreenVersion(screen, "generate", "Added screen");
  return { screen, uxPlan };
}

// ─────────────────────────────────────────────────────────────────────────────
// Stage 7 — refinement. A planner decides the minimal scope; only the screens
// it names are regenerated, everything else is left byte-for-byte untouched.
// ─────────────────────────────────────────────────────────────────────────────
export async function runRefinement(ctx: PipelineContext, input: { instruction: string; focusScreenId?: string }): Promise<{ summary: string; changedScreenIds: string[] }> {
  const { repo, gemini, projectId, signal } = ctx;
  const design = await loadDesignContext(ctx, "refine-plan");
  let screens = await repo.listScreens(projectId);
  const focus = input.focusScreenId ? screens.find((s) => s.id === input.focusScreenId) : undefined;
  await repo.addPrompt({ projectId, kind: "refine", content: input.instruction, screenId: focus?.id });

  return withRun(ctx, "refine", async (run) => {
    const plan = await run.stage("refine-plan", () =>
      gemini.planRefinement(
        { requirements: design.requirements, screens: screens.map((s) => s.spec).filter((s): s is ScreenSpec => Boolean(s)), instruction: input.instruction, focusSlug: focus?.slug },
        { signal },
      ),
    );
    run.emit({ type: "summary", message: plan.summary });

    let tokens = design.designSystem.tokens;
    let uxPlan = design.uxPlan;
    const changed: string[] = [];
    const label = input.instruction.slice(0, 160);

    if (plan.designSystemInstruction) {
      await run.stage("design-system", async () => {
        tokens = await gemini.refineTokens({ requirements: design.requirements, tokens, instruction: plan.designSystemInstruction as string }, { signal });
        const record = await repo.saveDesignSystem(projectId, tokens, label);
        run.emit({ type: "designSystem", designSystem: record });
      });
    }

    const work = plan.screenEdits.length + plan.newScreens.length + plan.removeScreens.length;
    if (work) {
      await run.stage("screens", async (progress) => {
        let done = 0;
        progress(done, work);

        const edits = plan.screenEdits
          .map((edit) => ({ edit, screen: screens.find((s) => s.slug === edit.slug) }))
          .filter((e): e is { edit: (typeof plan.screenEdits)[number]; screen: ScreenRecord } => Boolean(e.screen?.spec));
        const { failures } = await pool(edits, ctx.concurrency ?? 3, async ({ edit, screen }) => {
          const spec = await gemini.refineScreen(
            { requirements: design.requirements, uxPlan, tokens, screen: screen.spec as ScreenSpec, instruction: edit.instruction },
            { signal },
          );
          const updated = await repo.updateScreen(screen.id, { spec, status: "ready" });
          await repo.addScreenVersion(updated, "refine", label);
          changed.push(updated.id);
          run.emit({ type: "screen", screen: updated });
          progress(++done, work, screen.name);
        });
        if (failures.length) throw firstFailure(failures, failures.map((f) => f.item.screen.name));

        for (const added of plan.newScreens) {
          const result = await buildNewScreen(ctx, { requirements: design.requirements, uxPlan, tokens }, added, screens);
          uxPlan = result.uxPlan;
          screens = [...screens, result.screen];
          changed.push(result.screen.id);
          run.emit({ type: "screen", screen: result.screen });
          run.emit({ type: "uxPlan", uxPlan });
          progress(++done, work, added.name);
        }

        for (const slug of plan.removeScreens) {
          const target = screens.find((s) => s.slug === slug);
          if (target && screens.length > 1) {
            await repo.deleteScreen(target.id);
            screens = screens.filter((s) => s.id !== target.id);
            run.emit({ type: "screenRemoved", screenId: target.id });
          }
          progress(++done, work);
        }
      });
    }
    return { summary: plan.summary, changedScreenIds: changed };
  });
}

/** Regenerate one screen from its sitemap entry (wireframe → hi-fi), optionally steered by an instruction. */
export async function regenerateScreen(ctx: PipelineContext, input: { screenId: string; instruction?: string }): Promise<ScreenRecord> {
  const { repo, gemini, projectId, signal } = ctx;
  const design = await loadDesignContext(ctx, "wireframes");
  const screen = await repo.getScreen(input.screenId);
  if (!screen || screen.projectId !== projectId) throw new PipelineError("wireframes", new Error("Screen not found"));
  await repo.addPrompt({ projectId, kind: "regenerate", content: input.instruction?.trim() || `Regenerate "${screen.name}"`, screenId: screen.id });

  return withRun(ctx, "regenerate", async (run) => {
    const base =
      design.uxPlan.sitemap.find((n) => n.slug === screen.slug) ??
      ({ slug: screen.slug, name: screen.name, screenType: screen.screenType, purpose: screen.spec?.purpose || screen.name, linksTo: [], keyElements: [screen.name] } satisfies SitemapNode);
    const node: SitemapNode = input.instruction
      ? { ...base, purpose: `${base.purpose} Direction for this version: ${input.instruction}`.slice(0, 300) }
      : base;
    const uxPlan = design.uxPlan.sitemap.some((n) => n.slug === node.slug) ? design.uxPlan : { ...design.uxPlan, sitemap: [...design.uxPlan.sitemap, node] };

    const wireframe = await run.stage("wireframes", () => gemini.generateWireframe({ requirements: design.requirements, uxPlan, node }, { signal }));
    return run.stage("hifi", async () => {
      const spec = await gemini.generateHiFi({ requirements: design.requirements, uxPlan, tokens: design.designSystem.tokens, wireframe }, { signal });
      const updated = await repo.updateScreen(screen.id, { wireframeSpec: wireframe, spec: { ...spec, name: screen.name }, status: "ready" });
      await repo.addScreenVersion(updated, "regenerate", input.instruction?.slice(0, 160) || "Regenerated");
      run.emit({ type: "screen", screen: updated });
      return updated;
    });
  });
}

export async function addScreen(ctx: PipelineContext, input: { name: string; purpose: string }): Promise<ScreenRecord> {
  const design = await loadDesignContext(ctx, "screens");
  const screens = await ctx.repo.listScreens(ctx.projectId);
  await ctx.repo.addPrompt({ projectId: ctx.projectId, kind: "add_screen", content: `${input.name}: ${input.purpose}` });
  return withRun(ctx, "add_screen", (run) =>
    run.stage("screens", async () => {
      const result = await buildNewScreen(ctx, { requirements: design.requirements, uxPlan: design.uxPlan, tokens: design.designSystem.tokens }, input, screens);
      run.emit({ type: "uxPlan", uxPlan: result.uxPlan });
      run.emit({ type: "screen", screen: result.screen });
      return result.screen;
    }),
  );
}

export async function runCritique(ctx: PipelineContext) {
  const design = await loadDesignContext(ctx, "critique");
  const screens = (await ctx.repo.listScreens(ctx.projectId)).map((s) => s.spec).filter((s): s is ScreenSpec => Boolean(s));
  if (!screens.length) throw new PipelineError("critique", new Error("There are no screens to review yet"));
  return withRun(ctx, "critique", (run) =>
    run.stage("critique", async () => {
      const critique = await ctx.gemini.critique({ requirements: design.requirements, uxPlan: design.uxPlan, tokens: design.designSystem.tokens, screens }, { signal: ctx.signal });
      const project = await ctx.repo.updateProject(ctx.projectId, { critique });
      run.emit({ type: "project", project });
      return critique;
    }),
  );
}

const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * Generate (or reuse) one image asset. Assets are keyed by prompt hash per
 * project, so the same image description is generated once and shared by every
 * component that uses it. Failure is recorded on the asset row; the UI keeps a
 * placeholder and offers a retry.
 */
export async function generateAsset(
  ctx: PipelineContext,
  input: { subject: string; aspectRatio: string; force?: boolean },
): Promise<{ asset: AssetRecord; reused: boolean }> {
  const { repo, gemini, projectId, signal } = ctx;
  const subject = input.subject.trim();
  const promptHash = hashPrompt(subject);
  const existing = await repo.findAsset(projectId, promptHash);
  if (existing?.status === "ready" && existing.storagePath && !input.force) return { asset: existing, reused: true };

  const project = await repo.getProject(projectId);
  if (!project) throw new PipelineError("image", new Error("Project not found"));
  const designSystem = await repo.getDesignSystem(projectId);
  const run = await repo.createRun({ projectId, kind: "image", model: gemini.config.imageModel });

  try {
    const image = await gemini.generateImage({ subject, aspectRatio: input.aspectRatio, requirements: project.requirements, tokens: designSystem?.tokens }, { signal });
    const mimeType = EXTENSIONS[image.mimeType] ? image.mimeType : "image/jpeg";
    const path = `${repo.userId}/${projectId}/${promptHash}.${EXTENSIONS[mimeType]}`;
    if (existing?.storagePath && existing.storagePath !== path) await repo.removeAssetFiles([existing.storagePath]).catch(() => undefined);
    await repo.uploadAssetFile(path, Uint8Array.from(Buffer.from(image.data, "base64")), mimeType);
    const asset = await repo.upsertAsset({
      projectId, prompt: subject, promptHash, aspectRatio: input.aspectRatio, status: "ready", storagePath: path, mimeType, error: null, model: gemini.config.imageModel,
    });
    await repo.updateRun(run.id, { status: "succeeded", finished: true });
    return { asset, reused: false };
  } catch (error) {
    const cause = error instanceof GeminiError ? error : error instanceof Error && error.name === "RepoError" ? error : classifyGeminiError(error);
    const message = cause instanceof GeminiError ? cause.userMessage : cause.message;
    // Keep a previously generated image usable if regeneration fails.
    if (!(existing?.status === "ready" && existing.storagePath)) {
      await repo
        .upsertAsset({ projectId, prompt: subject, promptHash, aspectRatio: input.aspectRatio, status: "failed", error: message, model: gemini.config.imageModel })
        .catch(() => undefined);
    }
    await repo.updateRun(run.id, { status: cause instanceof GeminiError && cause.code === "aborted" ? "cancelled" : "failed", failedStage: "image", error: message.slice(0, 500), finished: true }).catch(() => undefined);
    throw new PipelineError("image", cause);
  }
}
