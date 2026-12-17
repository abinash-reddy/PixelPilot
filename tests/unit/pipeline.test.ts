// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GeminiService } from "@/lib/gemini/service";
import { FixtureTransport, type FixtureOptions } from "@/lib/gemini/testing/fixture-transport";
import { hashPrompt } from "@/lib/hash";
import { PipelineError, addScreen, generateAsset, regenerateScreen, runCritique, runGeneration, runRefinement } from "@/lib/pipeline";
import { MemoryRepo, MemoryStore } from "@/lib/repo/memory";
import { designTokensSchema, requirementsSchema, screenSpecSchema, uxPlanSchema } from "@/lib/schemas/design";
import type { PipelineEvent } from "@/lib/types";

const PROMPTS = {
  food: "Create a modern food delivery application with onboarding, login, restaurant discovery, menu, cart, checkout, order tracking and profile screens.",
  shop: "Design an e-commerce website for a sustainable furniture brand with a home page, product listing and checkout.",
  saas: "Build a SaaS analytics dashboard for subscription businesses with an overview, customers table and reports.",
};

async function setup(prompt: string, options: FixtureOptions = {}, store = new MemoryStore(), userId = "user-a") {
  const repo = new MemoryRepo(store, userId);
  const transport = new FixtureTransport(options);
  const gemini = new GeminiService(transport, { textModel: "fixture", imageModel: "fixture-image", imageEnabled: true, timeoutMs: 2000, maxRetries: 1, backoffMs: 1 });
  const project = await repo.createProject({ name: "Untitled project" });
  await repo.addPrompt({ projectId: project.id, kind: "initial", content: prompt });
  const events: PipelineEvent[] = [];
  const ctx = { repo, gemini, projectId: project.id, emit: (event: PipelineEvent) => events.push(event), concurrency: 2 };
  return { repo, transport, gemini, project, events, ctx, store };
}

const stageStatuses = (events: PipelineEvent[]) => {
  const final = new Map<string, string>();
  for (const event of events) if (event.type === "stage") final.set(event.stage, event.status);
  return Object.fromEntries(final);
};

describe("generation pipeline", () => {
  it("runs all six stages in order and persists every artefact", async () => {
    const { ctx, repo, project, events, transport } = await setup(PROMPTS.food);
    await runGeneration(ctx);

    expect(stageStatuses(events)).toEqual({ analyze: "done", "ux-plan": "done", "design-system": "done", wireframes: "done", hifi: "done", critique: "done" });
    const order = events.filter((e) => e.type === "stage" && e.status === "running" && e.done === undefined).map((e) => (e as { stage: string }).stage);
    expect([...new Set(order)]).toEqual(["analyze", "ux-plan", "design-system", "wireframes", "hifi", "critique"]);
    expect(events.at(-1)).toEqual({ type: "done", status: "succeeded" });

    const saved = await repo.getProject(project.id);
    expect(saved?.status).toBe("ready");
    expect(saved?.name).toBe("Saffron");
    expect(requirementsSchema.safeParse(saved?.requirements).success).toBe(true);
    expect(saved?.critique?.score).toBeGreaterThan(0);

    // UX plan and sitemap
    const uxPlan = await repo.getUxPlan(project.id);
    expect(uxPlanSchema.safeParse(uxPlan).success).toBe(true);
    expect(uxPlan!.sitemap.length).toBeGreaterThan(1);
    expect(uxPlan!.personas.length).toBeGreaterThan(0);

    // Multiple screens, each with a wireframe AND a high-fidelity spec
    const screens = await repo.listScreens(project.id);
    expect(screens.length).toBe(uxPlan!.sitemap.length);
    expect(screens.length).toBeGreaterThanOrEqual(3);
    for (const screen of screens) {
      expect(screen.status).toBe("ready");
      expect(screenSpecSchema.safeParse(screen.wireframeSpec).success).toBe(true);
      expect(screenSpecSchema.safeParse(screen.spec).success).toBe(true);
      expect(screen.spec!.slug).toBe(screen.slug);
      expect(await repo.listScreenVersions(screen.id)).toHaveLength(1);
    }
    // The two fidelity levels are genuinely different outputs
    expect(JSON.stringify(screens[0].wireframeSpec)).not.toBe(JSON.stringify(screens[0].spec));
    expect(JSON.stringify(screens[0].wireframeSpec)).not.toContain("imagePrompt");
    expect(JSON.stringify(screens[0].spec)).toContain("imagePrompt");

    // One model call per stage / per screen — real orchestration, with each stage fed by the previous one
    const stages = transport.calls.map((c) => c.stage);
    expect(stages.slice(0, 3)).toEqual(["analyze", "ux-plan", "design-system"]);
    expect(stages.filter((s) => s.startsWith("wireframe:"))).toHaveLength(screens.length);
    expect(stages.filter((s) => s.startsWith("hifi:"))).toHaveLength(screens.length);
    expect(stages.at(-1)).toBe("critique");
    expect(transport.calls[1].input).toContain('"projectName":"Saffron"'); // UX planner receives stage 1 output
    expect(transport.calls.find((c) => c.stage.startsWith("hifi:"))!.input).toContain("Wireframe to convert"); // hi-fi receives the wireframe
    expect(transport.calls.find((c) => c.stage.startsWith("hifi:"))!.input).toContain("#C2410C"); // …and the design system

    const runs = await repo.listRuns(project.id);
    expect(runs[0]).toMatchObject({ kind: "generate", status: "succeeded", failedStage: null });
    expect(runs[0].stages.map((s) => s.stage)).toEqual(["analyze", "ux-plan", "design-system", "wireframes", "hifi", "critique"]);
  });

  it("uses one design system for every screen of a project", async () => {
    const { ctx, repo, project } = await setup(PROMPTS.shop);
    await runGeneration(ctx);
    const systems = await repo.listDesignSystems(project.id);
    expect(systems).toHaveLength(1);
    expect(systems[0].isCurrent).toBe(true);
    expect(designTokensSchema.safeParse(systems[0].tokens).success).toBe(true);
    // Screens carry no colours or fonts of their own: styling can only come from the shared tokens.
    for (const screen of await repo.listScreens(project.id)) {
      expect(JSON.stringify(screen.spec)).not.toMatch(/#[0-9a-fA-F]{6}\b|font-family|fontFamily/);
    }
  });

  it("produces genuinely different projects for different prompts", async () => {
    const results = await Promise.all(
      Object.values(PROMPTS).map(async (prompt) => {
        const { ctx, repo, project } = await setup(prompt);
        await runGeneration(ctx);
        return { project: (await repo.getProject(project.id))!, screens: await repo.listScreens(project.id), tokens: (await repo.getDesignSystem(project.id))!.tokens };
      }),
    );
    const [food, shop, saas] = results;
    expect(food.project.platform).toBe("mobile");
    expect(shop.project.platform).toBe("desktop");
    expect(saas.project.platform).toBe("desktop");
    expect(new Set(results.map((r) => r.project.appType)).size).toBe(3);
    expect(new Set(results.map((r) => r.tokens.colors.primary)).size).toBe(3);
    expect(new Set(results.map((r) => r.tokens.typography.headingFont)).size).toBe(3);
    expect(new Set(results.map((r) => r.screens.map((s) => s.slug).join(","))).size).toBe(3);

    const types = (r: (typeof results)[number]) => new Set(r.screens.flatMap((s) => s.spec!.components.map((c) => c.type)));
    expect(types(food).has("bottomNav")).toBe(true);
    expect(types(food).has("map")).toBe(true);
    expect(types(shop).has("navbar")).toBe(true);
    expect(types(shop).has("productGrid")).toBe(true);
    expect(types(saas).has("sidebar")).toBe(true);
    expect(types(saas).has("chart")).toBe(true);
    expect(types(saas).has("table")).toBe(true);
    expect(types(food).has("sidebar")).toBe(false);
    expect(types(saas).has("bottomNav")).toBe(false);
    expect(food.screens[0].spec!.viewport.width).toBe(390);
    expect(saas.screens[0].spec!.viewport.width).toBe(1440);
  });

  it("reports the failed stage, keeps completed work, and resumes without repeating it", async () => {
    const failure = Object.assign(new Error("Service unavailable"), { status: 503 });
    const { ctx, repo, project, events, transport } = await setup(PROMPTS.food, { failures: { "hifi:menu": { error: failure, times: 2 } } });

    await expect(runGeneration(ctx)).rejects.toBeInstanceOf(PipelineError);
    const error = events.find((e) => e.type === "error");
    expect(error).toMatchObject({ stage: "hifi", code: "unavailable", retryable: true });
    expect((error as { message: string }).message).toMatch(/temporarily unavailable/i);
    expect(events.at(-1)).toEqual({ type: "done", status: "failed" });
    expect(stageStatuses(events)).toMatchObject({ analyze: "done", wireframes: "done", hifi: "failed" });

    expect((await repo.getProject(project.id))?.status).toBe("failed");
    expect((await repo.listRuns(project.id))[0]).toMatchObject({ status: "failed", failedStage: "hifi" });
    const partial = await repo.listScreens(project.id);
    expect(partial.filter((s) => s.spec).length).toBe(partial.length - 1); // the other screens were kept
    expect(partial.find((s) => s.slug === "menu")?.wireframeSpec).toBeTruthy();

    // Resume
    const before = transport.calls.length;
    events.length = 0;
    await runGeneration(ctx);
    const resumed = transport.calls.slice(before).map((c) => c.stage);
    expect(resumed).toEqual(["hifi:menu", "critique"]);
    expect(stageStatuses(events)).toEqual({ analyze: "skipped", "ux-plan": "skipped", "design-system": "skipped", wireframes: "skipped", hifi: "done", critique: "done" });
    expect((await repo.getProject(project.id))?.status).toBe("ready");
    expect((await repo.listScreens(project.id)).every((s) => s.spec)).toBe(true);
  });

  it("does not retry or continue when the quota is exhausted", async () => {
    const quota = Object.assign(new Error("quota"), { status: 429, error: { error: { code: "quota_exceeded" } } });
    const { ctx, events, transport, repo, project } = await setup(PROMPTS.saas, { failures: { "ux-plan": { error: quota } } });
    await expect(runGeneration(ctx)).rejects.toMatchObject({ stage: "ux-plan", code: "quota" });
    expect(transport.calls.map((c) => c.stage)).toEqual(["analyze", "ux-plan"]);
    expect(events.find((e) => e.type === "error")).toMatchObject({ code: "quota", stage: "ux-plan" });
    expect((await repo.getProject(project.id))?.requirements).toBeTruthy(); // stage 1 output survived
  });

  it("can be cancelled mid-run", async () => {
    const controller = new AbortController();
    const { ctx, events, repo, project } = await setup(PROMPTS.food, { delayMs: 20 });
    const pending = runGeneration({ ...ctx, signal: controller.signal, emit: (event) => {
      events.push(event);
      if (event.type === "stage" && event.stage === "wireframes" && event.status === "running") controller.abort();
    } });
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
    expect(events.at(-1)).toEqual({ type: "done", status: "cancelled" });
    expect((await repo.listRuns(project.id))[0].status).toBe("cancelled");
    expect((await repo.getDesignSystem(project.id))).toBeTruthy(); // earlier stages are saved
  });

  it("the critic failing does not turn a finished project into a failed one", async () => {
    const { ctx, repo, project } = await setup(PROMPTS.food, { failures: { critique: { error: Object.assign(new Error("bad"), { status: 400 }) } } });
    await expect(runGeneration(ctx)).rejects.toMatchObject({ stage: "critique" });
    expect((await repo.getProject(project.id))?.status).toBe("ready");
    expect((await repo.listScreens(project.id)).every((s) => s.status === "ready")).toBe(true);
  });
});

describe("refinement", () => {
  it("changes only the targeted screen and records a new version", async () => {
    const { ctx, repo, project, transport, events } = await setup(PROMPTS.food);
    await runGeneration(ctx);
    const before = await repo.listScreens(project.id);
    const target = before.find((s) => s.slug === "menu")!;
    const tokensBefore = await repo.getDesignSystem(project.id);
    transport.calls.length = 0;
    events.length = 0;

    const result = await runRefinement(ctx, { instruction: "Add a note about allergens", focusScreenId: target.id });

    const after = await repo.listScreens(project.id);
    expect(result.changedScreenIds).toEqual([target.id]);
    for (const screen of after) {
      const previous = before.find((s) => s.id === screen.id)!;
      if (screen.id === target.id) {
        expect(screen.spec).not.toEqual(previous.spec);
        expect(JSON.stringify(screen.spec)).toContain("Add a note about allergens");
        expect(screen.spec!.components.length).toBe(previous.spec!.components.length + 1);
      } else {
        expect(screen.spec).toEqual(previous.spec); // untouched, byte for byte
        expect(screen.updatedAt).toBe(previous.updatedAt);
      }
    }
    expect(transport.calls.map((c) => c.stage)).toEqual(["refine-plan", "refine:menu"]);
    expect(await repo.getDesignSystem(project.id)).toEqual(tokensBefore);

    const versions = await repo.listScreenVersions(target.id);
    expect(versions.map((v) => v.source)).toEqual(["refine", "generate"]);
    expect(versions[0].version).toBe(2);
    expect(versions[1].spec).toEqual(target.spec); // the original is preserved
    expect((await repo.listPrompts(project.id)).at(-1)).toMatchObject({ kind: "refine", content: "Add a note about allergens", screenId: target.id });
    expect(events.some((e) => e.type === "summary")).toBe(true);
  });

  it("applies design-system changes globally without regenerating any screen", async () => {
    const { ctx, repo, project, transport } = await setup(PROMPTS.shop);
    await runGeneration(ctx);
    const before = await repo.listScreens(project.id);
    transport.calls.length = 0;

    await runRefinement(ctx, { instruction: "Change the primary colour to #0F766E" });

    expect(transport.calls.map((c) => c.stage)).toEqual(["refine-plan", "refine-tokens"]);
    const systems = await repo.listDesignSystems(project.id);
    expect(systems).toHaveLength(2);
    expect(systems[0]).toMatchObject({ version: 2, isCurrent: true });
    expect(systems[0].tokens.colors.primary).toBe("#0F766E");
    expect(systems[1].isCurrent).toBe(false);
    expect(await repo.listScreens(project.id)).toEqual(before);
  });

  it("can add a screen on request and extends the sitemap", async () => {
    const { ctx, repo, project } = await setup(PROMPTS.food);
    await runGeneration(ctx);
    const count = (await repo.listScreens(project.id)).length;
    await runRefinement(ctx, { instruction: "Add a favourites screen" });
    const screens = await repo.listScreens(project.id);
    expect(screens).toHaveLength(count + 1);
    const added = screens.at(-1)!;
    expect(added.slug).toBe("favourites");
    expect(added.spec && added.wireframeSpec).toBeTruthy();
    expect((await repo.getUxPlan(project.id))!.sitemap.some((n) => n.slug === "favourites")).toBe(true);
  });

  it("refuses to refine a project that has not been generated", async () => {
    const { ctx } = await setup(PROMPTS.food);
    await expect(runRefinement(ctx, { instruction: "Make it blue" })).rejects.toThrow(/Generate the project/);
  });
});

describe("screen operations", () => {
  it("regenerates one screen, leaving the others alone", async () => {
    const { ctx, repo, project, transport } = await setup(PROMPTS.saas);
    await runGeneration(ctx);
    const before = await repo.listScreens(project.id);
    transport.calls.length = 0;
    const updated = await regenerateScreen(ctx, { screenId: before[1].id, instruction: "Lead with the search" });
    expect(transport.calls.map((c) => c.stage)).toEqual([`wireframe:${before[1].slug}`, `hifi:${before[1].slug}`]);
    expect(transport.calls[0].input).toContain("Lead with the search");
    expect(updated.id).toBe(before[1].id);
    expect((await repo.listScreenVersions(updated.id)).map((v) => v.source)).toEqual(["regenerate", "generate"]);
    const after = await repo.listScreens(project.id);
    expect(after[0]).toEqual(before[0]);
    expect(after[2]).toEqual(before[2]);
  });

  it("adds a screen through the same wireframe → hi-fi stages", async () => {
    const { ctx, repo, project } = await setup(PROMPTS.shop);
    await runGeneration(ctx);
    const screen = await addScreen(ctx, { name: "Wishlist", purpose: "Saved products the shopper wants to revisit" });
    expect(screen.slug).toBe("wishlist");
    expect(screen.status).toBe("ready");
    expect(screen.spec!.viewport.platform).toBe("desktop");
    expect(screen.position).toBe((await repo.listScreens(project.id)).length - 1);
  });

  it("re-runs the critic on demand", async () => {
    const { ctx, repo, project } = await setup(PROMPTS.food);
    await runGeneration(ctx);
    await repo.updateProject(project.id, { critique: null });
    const critique = await runCritique(ctx);
    expect(critique.issues.length).toBeGreaterThan(0);
    expect((await repo.getProject(project.id))?.critique).toEqual(critique);
  });
});

describe("image assets", () => {
  it("generates, stores and reuses an asset by prompt", async () => {
    const { ctx, repo, project, transport, store } = await setup(PROMPTS.food);
    await runGeneration(ctx);
    const subject = "Steaming bowl of tonkotsu ramen";

    const first = await generateAsset(ctx, { subject, aspectRatio: "1:1" });
    expect(first.reused).toBe(false);
    expect(first.asset).toMatchObject({ status: "ready", promptHash: hashPrompt(subject), mimeType: "image/png", model: "fixture-image" });
    expect(first.asset.storagePath).toBe(`user-a/${project.id}/${hashPrompt(subject)}.png`);
    expect(store.files.get(first.asset.storagePath!)!.bytes.length).toBeGreaterThan(20);
    expect(transport.imageCalls[0].prompt).toContain(subject);
    expect(transport.imageCalls[0].prompt).toContain("No text");

    const second = await generateAsset(ctx, { subject: `  ${subject.toUpperCase()} `, aspectRatio: "1:1" });
    expect(second.reused).toBe(true);
    expect(second.asset.id).toBe(first.asset.id);
    expect(transport.imageCalls).toHaveLength(1);

    await generateAsset(ctx, { subject, aspectRatio: "1:1", force: true }); // explicit regeneration
    expect(transport.imageCalls).toHaveLength(2);
    expect(await repo.listAssets(project.id)).toHaveLength(1);
  });

  it("records a failure and leaves the UI on placeholders when image generation is unavailable", async () => {
    const quota = Object.assign(new Error("quota"), { status: 429, error: { error: { code: "quota_exceeded" } } });
    const { ctx, repo, project } = await setup(PROMPTS.food, { failures: { image: { error: quota } } });
    await runGeneration(ctx); // the UI pipeline itself is unaffected by image quota
    expect((await repo.getProject(project.id))?.status).toBe("ready");

    await expect(generateAsset(ctx, { subject: "A croissant", aspectRatio: "4:3" })).rejects.toMatchObject({ stage: "image", code: "quota" });
    const [asset] = await repo.listAssets(project.id);
    expect(asset).toMatchObject({ status: "failed", storagePath: null });
    expect(asset.error).toMatch(/quota/i);
    expect((await repo.listRuns(project.id))[0]).toMatchObject({ kind: "image", status: "failed" });
  });
});

describe("ownership (in-memory repository)", () => {
  it("hides one user's project from another", async () => {
    const store = new MemoryStore();
    const a = await setup(PROMPTS.food, {}, store, "user-a");
    await runGeneration(a.ctx);
    const b = new MemoryRepo(store, "user-b");
    expect(await b.getProject(a.project.id)).toBeNull();
    expect(await b.listProjects()).toEqual([]);
    expect(await b.listScreens(a.project.id)).toEqual([]);
    await expect(b.updateProject(a.project.id, { name: "Mine now" })).rejects.toMatchObject({ code: "not_found" });
    await expect(b.deleteProject(a.project.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(runGeneration({ ...a.ctx, repo: b })).rejects.toThrow(/not found/i);
    expect((await a.repo.getProject(a.project.id))?.name).toBe("Saffron");
  });
});
