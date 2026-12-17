import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, enforceAiLimits, parseId, pipelineContext, readJson, requireUser, route, streamPipeline } from "@/lib/api";
import { addScreen } from "@/lib/pipeline";
import { slugify } from "@/lib/schemas/design";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: Promise<{ id: string }> };

const MAX_SCREENS = 24;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name: z.string().trim().min(2).max(60), purpose: z.string().trim().min(5).max(300) }),
  z.object({ action: z.literal("duplicate"), screenId: z.uuid() }),
  z.object({ action: z.literal("reorder"), order: z.array(z.uuid()).min(1).max(MAX_SCREENS) }),
]);

export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const id = parseId((await params).id, "project");
  if (!(await ctx.repo.getProject(id))) throw new ApiError(404, "not_found", "Project not found.");
  const body = await readJson(request, schema);
  const screens = await ctx.repo.listScreens(id);

  if (body.action === "reorder") {
    const known = new Set(screens.map((s) => s.id));
    if (body.order.some((screenId) => !known.has(screenId))) throw new ApiError(400, "invalid_request", "Unknown screen in order.");
    await Promise.all(body.order.map((screenId, position) => ctx.repo.updateScreen(screenId, { position })));
    return NextResponse.json({ screens: await ctx.repo.listScreens(id) });
  }

  if (screens.length >= MAX_SCREENS) throw new ApiError(409, "limit", `A project can hold up to ${MAX_SCREENS} screens.`);

  if (body.action === "duplicate") {
    const source = screens.find((s) => s.id === body.screenId);
    if (!source) throw new ApiError(404, "not_found", "Screen not found.");
    const taken = new Set(screens.map((s) => s.slug));
    let slug = slugify(`${source.slug}-copy`);
    for (let n = 2; taken.has(slug); n++) slug = slugify(`${source.slug}-copy-${n}`);
    const name = `${source.name} copy`.slice(0, 60);
    // Make room right after the source screen.
    await Promise.all(screens.filter((s) => s.position > source.position).map((s) => ctx.repo.updateScreen(s.id, { position: s.position + 1 })));
    const screen = await ctx.repo.createScreen(id, {
      slug, name, screenType: source.screenType, position: source.position + 1, status: source.status,
      spec: source.spec ? { ...source.spec, slug, name } : null,
      wireframeSpec: source.wireframeSpec ? { ...source.wireframeSpec, slug, name } : null,
    });
    if (screen.spec) await ctx.repo.addScreenVersion(screen, "duplicate", `Duplicated from ${source.name}`);
    return NextResponse.json({ screen, screens: await ctx.repo.listScreens(id) }, { status: 201 });
  }

  await enforceAiLimits(ctx);
  const base = pipelineContext(ctx, id);
  return streamPipeline(request, (emit, signal) => addScreen({ ...base, emit, signal }, { name: body.name, purpose: body.purpose }));
});
