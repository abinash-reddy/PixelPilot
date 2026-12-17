import { beforeAll, describe, expect, it } from "vitest";
import { GeminiService } from "@/lib/gemini/service";
import { FixtureTransport } from "@/lib/gemini/testing/fixture-transport";
import { hashPrompt } from "@/lib/hash";
import { PipelineError, generateAsset, runGeneration, runRefinement } from "@/lib/pipeline";
import { ASSET_BUCKET, SupabaseRepo } from "@/lib/repo/supabase";
import { RepoError } from "@/lib/repo/types";
import type { PipelineEvent } from "@/lib/types";
import { PASSWORD, SUPABASE_KEY, SUPABASE_URL, anonClient, createUser, uniqueEmail, type TestUser } from "../helpers/supabase";

const PROMPT = "Create a modern food delivery application with onboarding, login, restaurant discovery, menu, cart, checkout, order tracking and profile screens.";
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));

const TABLES = ["prompts", "ux_plans", "design_systems", "screens", "screen_versions", "design_assets", "generation_runs"] as const;

const service = (transport: FixtureTransport) =>
  new GeminiService(transport, { textModel: "fixture", imageModel: "fixture-image", imageEnabled: true, timeoutMs: 5000, maxRetries: 1, backoffMs: 1 });

let alice: TestUser;
let bob: TestUser;
let aliceRepo: SupabaseRepo;
let bobRepo: SupabaseRepo;
let projectId: string;
let assetPath: string;

beforeAll(async () => {
  expect(SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL").not.toBe("");
  expect(SUPABASE_KEY, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY").not.toBe("");
  [alice, bob] = await Promise.all([createUser("alice"), createUser("bob")]);
  aliceRepo = new SupabaseRepo(alice.client, alice.id);
  bobRepo = new SupabaseRepo(bob.client, bob.id);
});

describe("authentication", () => {
  it("creates a profile row for each new user", async () => {
    const { data, error } = await alice.client.from("profiles").select("id,email,display_name");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: alice.id, email: alice.email, display_name: alice.email.split("@")[0] }]);
  });

  it("rejects a wrong password and accepts the right one", async () => {
    const client = anonClient();
    const bad = await client.auth.signInWithPassword({ email: alice.email, password: "not-the-password" });
    expect(bad.error).not.toBeNull();
    expect(bad.data.session).toBeNull();
    const good = await client.auth.signInWithPassword({ email: alice.email, password: PASSWORD });
    expect(good.error).toBeNull();
    expect(good.data.user?.id).toBe(alice.id);
  });

  it("rejects weak passwords and unknown accounts", async () => {
    const client = anonClient();
    expect((await client.auth.signUp({ email: uniqueEmail("weak"), password: "123" })).error).not.toBeNull();
    expect((await client.auth.signInWithPassword({ email: uniqueEmail("ghost"), password: PASSWORD })).error).not.toBeNull();
  });

  it("gives signed-out visitors nothing", async () => {
    const anon = anonClient();
    for (const table of ["profiles", "projects", ...TABLES]) {
      const { data, error } = await anon.from(table).select("*").limit(5);
      expect(data?.length ?? 0, table).toBe(0);
      expect(error, `${table} must be denied outright for anon`).not.toBeNull();
    }
    const insert = await anon.from("projects").insert({ name: "anon project", user_id: alice.id });
    expect(insert.error).not.toBeNull();
  });
});

describe("generation pipeline persisted to Postgres", () => {
  it("runs the whole pipeline through SupabaseRepo and stores every artefact", async () => {
    const project = await aliceRepo.createProject({ name: "Untitled project" });
    projectId = project.id;
    await aliceRepo.addPrompt({ projectId, kind: "initial", content: PROMPT });
    const events: PipelineEvent[] = [];
    await runGeneration({ repo: aliceRepo, gemini: service(new FixtureTransport()), projectId, emit: (e) => events.push(e), concurrency: 2 });
    expect(events.at(-1)).toEqual({ type: "done", status: "succeeded" });

    const saved = await aliceRepo.getProject(projectId);
    expect(saved).toMatchObject({ status: "ready", name: "Saffron", userId: alice.id });
    expect(saved?.requirements?.projectName).toBe("Saffron");
    expect(saved?.critique).not.toBeNull();
    expect((await aliceRepo.getUxPlan(projectId))!.sitemap.length).toBeGreaterThan(2);
    expect((await aliceRepo.getDesignSystem(projectId))!.tokens.colors.primary).toBe("#C2410C");
    const screens = await aliceRepo.listScreens(projectId);
    expect(screens.length).toBeGreaterThanOrEqual(3);
    for (const screen of screens) {
      expect(screen.status).toBe("ready");
      expect(screen.spec?.components.length).toBeGreaterThan(0);
      expect(screen.wireframeSpec?.components.length).toBeGreaterThan(0);
    }
    const runs = await aliceRepo.listRuns(projectId);
    expect(runs[0]).toMatchObject({ kind: "generate", status: "succeeded" });
    expect(runs[0].finishedAt).not.toBeNull();
    expect(runs[0].stages.map((s) => s.status)).toEqual(Array(6).fill("done"));
    expect(await aliceRepo.countRunsSince(new Date(Date.now() - 3_600_000).toISOString())).toBe(1);
    expect(await bobRepo.countRunsSince(new Date(Date.now() - 3_600_000).toISOString())).toBe(0);
  });

  it("is still there after signing out and back in on a fresh client", async () => {
    const fresh = anonClient();
    const { data, error } = await fresh.auth.signInWithPassword({ email: alice.email, password: PASSWORD });
    expect(error).toBeNull();
    const repo = new SupabaseRepo(fresh, data.user!.id);
    const list = await repo.listProjects();
    expect(list.map((p) => p.id)).toContain(projectId);
    const summary = list.find((p) => p.id === projectId)!;
    expect(summary.name).toBe("Saffron");
    expect(summary.screenCount).toBeGreaterThanOrEqual(3);
    expect((await repo.listScreens(projectId)).length).toBe(summary.screenCount);
    expect((await repo.listPrompts(projectId)).some((p) => p.content === PROMPT)).toBe(true);
    await fresh.auth.signOut();
    expect((await fresh.from("projects").select("id")).data?.length ?? 0).toBe(0);
  });

  it("stores refinements as new versions and restores old ones", async () => {
    const [target, untouched] = await aliceRepo.listScreens(projectId);
    const before = JSON.stringify(target.spec);
    const events: PipelineEvent[] = [];
    await runRefinement({ repo: aliceRepo, gemini: service(new FixtureTransport()), projectId, emit: (e) => events.push(e), concurrency: 2 }, { instruction: "Make the headline bolder and tighten the layout", focusScreenId: target.id });
    expect(events.at(-1)).toEqual({ type: "done", status: "succeeded" });

    const after = (await aliceRepo.getScreen(target.id))!;
    expect(JSON.stringify(after.spec)).not.toBe(before);
    expect(JSON.stringify((await aliceRepo.getScreen(untouched.id))!.spec)).toBe(JSON.stringify(untouched.spec));
    const versions = await aliceRepo.listScreenVersions(target.id);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions.map((v) => v.source)).toEqual(["refine", "generate"]);
    expect(JSON.stringify(versions[1].spec)).toBe(before);
    expect((await aliceRepo.getScreenVersion(versions[1].id))?.screenId).toBe(target.id);
    expect((await aliceRepo.listPrompts(projectId)).filter((p) => p.kind === "refine")).toHaveLength(1);
  });

  it("versions the design system and keeps exactly one current", async () => {
    const current = (await aliceRepo.getDesignSystem(projectId))!;
    const next = await aliceRepo.saveDesignSystem(projectId, { ...current.tokens, colors: { ...current.tokens.colors, primary: "#1D4ED8" } }, "Manual edit");
    expect(next.version).toBe(current.version + 1);
    const all = await aliceRepo.listDesignSystems(projectId);
    expect(all.filter((d) => d.isCurrent)).toHaveLength(1);
    expect((await aliceRepo.getDesignSystem(projectId))!.tokens.colors.primary).toBe("#1D4ED8");
    const coalesced = await aliceRepo.saveDesignSystem(projectId, { ...current.tokens, colors: { ...current.tokens.colors, primary: "#1E40AF" } }, "Manual edit", 60_000);
    expect(coalesced.version).toBe(next.version);
    expect((await aliceRepo.listDesignSystems(projectId)).length).toBe(all.length);
  });
});

describe("asset storage", () => {
  it("generates an image once, stores it privately and reuses it", async () => {
    const transport = new FixtureTransport();
    const ctx = { repo: aliceRepo, gemini: service(transport), projectId, emit: () => undefined, concurrency: 1 };
    const prompt = "Steaming bowl of ramen, overhead, warm light";
    const { asset, reused } = await generateAsset(ctx, { subject: prompt, aspectRatio: "1:1" });
    expect(reused).toBe(false);
    expect(asset).toMatchObject({ status: "ready", promptHash: hashPrompt(prompt) });
    expect(asset.storagePath).toMatch(new RegExp(`^${alice.id}/${projectId}/`));
    assetPath = asset.storagePath!;
    const file = await aliceRepo.downloadAssetFile(assetPath);
    expect(file.bytes.byteLength).toBeGreaterThan(50);
    expect(file.mimeType).toMatch(/^image\//);

    const again = await generateAsset(ctx, { subject: prompt, aspectRatio: "1:1" });
    expect(again.reused).toBe(true);
    expect(again.asset.id).toBe(asset.id);
    expect(transport.imageCalls).toHaveLength(1);
    expect((await aliceRepo.listAssets(projectId)).filter((a) => a.promptHash === hashPrompt(prompt))).toHaveLength(1);
  });

  it("records a failed image instead of hiding it", async () => {
    const ctx = { repo: aliceRepo, gemini: service(new FixtureTransport({ failures: { image: { error: Object.assign(new Error("unavailable"), { status: 503 }) } } })), projectId, emit: () => undefined, concurrency: 1 };
    const prompt = "A failing image prompt";
    await expect(generateAsset(ctx, { subject: prompt, aspectRatio: "4:3" })).rejects.toBeInstanceOf(PipelineError);
    const record = await aliceRepo.findAsset(projectId, hashPrompt(prompt));
    expect(record?.status).toBe("failed");
    expect(record?.error).toBeTruthy();
    expect(record?.storagePath).toBeNull();
  });

  it("has no public URL and no cross-user or anonymous access", async () => {
    const publicUrl = alice.client.storage.from(ASSET_BUCKET).getPublicUrl(assetPath).data.publicUrl;
    expect((await fetch(publicUrl)).ok).toBe(false);
    expect((await anonClient().storage.from(ASSET_BUCKET).download(assetPath)).error).not.toBeNull();

    const bobStorage = bob.client.storage.from(ASSET_BUCKET);
    expect((await bobStorage.download(assetPath)).error).not.toBeNull();
    await expect(bobRepo.downloadAssetFile(assetPath)).rejects.toBeInstanceOf(RepoError);
    expect((await bobStorage.list(`${alice.id}/${projectId}`)).data ?? []).toHaveLength(0);
    expect((await bobStorage.createSignedUrl(assetPath, 60)).error).not.toBeNull();
    // Bob cannot write into, overwrite or delete from Alice's folder.
    expect((await bobStorage.upload(`${alice.id}/${projectId}/intruder.png`, PNG, { contentType: "image/png" })).error).not.toBeNull();
    expect((await bobStorage.upload(assetPath, PNG, { contentType: "image/png", upsert: true })).error).not.toBeNull();
    await bobStorage.remove([assetPath]);
    expect((await aliceRepo.downloadAssetFile(assetPath)).bytes.byteLength).toBeGreaterThan(50);
    // …but can use their own.
    const own = `${bob.id}/scratch/${Date.now()}.png`;
    expect((await bobStorage.upload(own, PNG, { contentType: "image/png" })).error).toBeNull();
    expect((await bobStorage.remove([own])).error).toBeNull();
  });

  it("rejects files that are not images", async () => {
    const upload = await alice.client.storage.from(ASSET_BUCKET).upload(`${alice.id}/${projectId}/evil.html`, new TextEncoder().encode("<script>1</script>"), { contentType: "text/html" });
    expect(upload.error).not.toBeNull();
  });
});

describe("row level security: one user cannot touch another's project", () => {
  it("hides every table's rows from the other user", async () => {
    expect((await bob.client.from("projects").select("id").eq("id", projectId)).data).toEqual([]);
    for (const table of TABLES) {
      const mine = await alice.client.from(table).select("id").eq("project_id", projectId);
      expect(mine.data?.length ?? 0, `${table} should have rows for the owner`).toBeGreaterThan(0);
      const theirs = await bob.client.from(table).select("id").eq("project_id", projectId);
      expect(theirs.data, table).toEqual([]);
    }
    expect((await bob.client.from("profiles").select("id")).data).toEqual([{ id: bob.id }]);
    expect(await bobRepo.listProjects()).toEqual([]);
    expect(await bobRepo.getProject(projectId)).toBeNull();
    expect(await bobRepo.listScreens(projectId)).toEqual([]);
    expect(await bobRepo.getUxPlan(projectId)).toBeNull();
    expect(await bobRepo.getDesignSystem(projectId)).toBeNull();
    expect(await bobRepo.listAssets(projectId)).toEqual([]);
  });

  it("ignores the other user's updates and deletes", async () => {
    const before = await aliceRepo.getProject(projectId);
    const screens = await aliceRepo.listScreens(projectId);

    expect((await bob.client.from("projects").update({ name: "hijacked" }).eq("id", projectId).select()).data).toEqual([]);
    expect((await bob.client.from("projects").delete().eq("id", projectId).select()).data).toEqual([]);
    expect((await bob.client.from("screens").update({ name: "hijacked" }).eq("project_id", projectId).select()).data).toEqual([]);
    expect((await bob.client.from("profiles").update({ display_name: "hijacked" }).eq("id", alice.id).select()).data).toEqual([]);
    for (const table of TABLES) {
      expect((await bob.client.from(table).delete().eq("project_id", projectId).select()).data, table).toEqual([]);
    }
    await expect(bobRepo.updateProject(projectId, { name: "hijacked" })).rejects.toBeInstanceOf(RepoError);
    await expect(bobRepo.updateScreen(screens[0].id, { name: "hijacked" })).rejects.toBeInstanceOf(RepoError);
    await bobRepo.deleteProject(projectId).catch(() => undefined);

    expect((await aliceRepo.getProject(projectId))?.name).toBe(before?.name);
    expect((await aliceRepo.listScreens(projectId)).map((s) => s.name)).toEqual(screens.map((s) => s.name));
  });

  it("refuses inserts into another user's project, with or without a forged owner", async () => {
    const screen = (await aliceRepo.listScreens(projectId))[0];
    const rows: Record<(typeof TABLES)[number], Record<string, unknown>> = {
      prompts: { kind: "refine", content: "inject" },
      ux_plans: { plan: {}, sitemap: [] },
      design_systems: { version: 99, tokens: {}, is_current: false },
      screens: { slug: "intruder", name: "Intruder" },
      screen_versions: { screen_id: screen.id, version: 99, name: "x", spec: {}, source: "edit" },
      design_assets: { prompt: "x", prompt_hash: "intruder" },
      generation_runs: { kind: "generate" },
    };
    for (const table of TABLES) {
      const asSelf = await bob.client.from(table).insert({ ...rows[table], project_id: projectId });
      expect(asSelf.error, `${table}: insert as self into foreign project`).not.toBeNull();
      const forged = await bob.client.from(table).insert({ ...rows[table], project_id: projectId, user_id: alice.id });
      expect(forged.error, `${table}: insert with forged user_id`).not.toBeNull();
    }
    expect((await bob.client.from("projects").insert({ name: "forged", user_id: alice.id })).error).not.toBeNull();
    await expect(bobRepo.addPrompt({ projectId, kind: "refine", content: "inject" })).rejects.toBeInstanceOf(RepoError);
    expect((await aliceRepo.listPrompts(projectId)).some((p) => p.content === "inject")).toBe(false);
  });

  it("refuses to move a row into another user's project or reassign its owner", async () => {
    const bobProject = await bobRepo.createProject({ name: "Bob's project" });
    const bobScreen = await bobRepo.createScreen(bobProject.id, { slug: "home", name: "Home", screenType: "generic", position: 0, status: "planned" });
    expect((await bob.client.from("screens").update({ project_id: projectId }).eq("id", bobScreen.id)).error).not.toBeNull();
    expect((await bob.client.from("screens").update({ user_id: alice.id }).eq("id", bobScreen.id)).error).not.toBeNull();
    expect((await bob.client.from("projects").update({ user_id: alice.id }).eq("id", bobProject.id)).error).not.toBeNull();
    expect((await aliceRepo.listProjects()).map((p) => p.id)).not.toContain(bobProject.id);
    expect((await bobRepo.getScreen(bobScreen.id))?.projectId).toBe(bobProject.id);
    await bobRepo.deleteProject(bobProject.id);
  });

  it("stops the pipeline when it is pointed at someone else's project", async () => {
    const transport = new FixtureTransport();
    await expect(runGeneration({ repo: bobRepo, gemini: service(transport), projectId, emit: () => undefined, concurrency: 1 })).rejects.toBeInstanceOf(PipelineError);
    expect(transport.calls).toHaveLength(0);
  });
});

describe("deletion", () => {
  it("cascades to every child row and removes stored files", async () => {
    const paths = (await aliceRepo.listAssets(projectId)).map((a) => a.storagePath).filter((p): p is string => !!p);
    expect(paths).toContain(assetPath);
    await aliceRepo.removeAssetFiles(paths);
    await aliceRepo.deleteProject(projectId);
    expect(await aliceRepo.getProject(projectId)).toBeNull();
    for (const table of TABLES) {
      expect((await alice.client.from(table).select("id").eq("project_id", projectId)).data, table).toEqual([]);
    }
    await expect(aliceRepo.downloadAssetFile(assetPath)).rejects.toBeInstanceOf(RepoError);
  });
});
