import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, parseId, readJson, requireUser, route, type AuthedContext } from "@/lib/api";
import { normalizeScreen } from "@/lib/gemini/normalize";
import { screenSpecSchema } from "@/lib/schemas/design";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string; screenId: string }> };

async function loadScreen(ctx: AuthedContext, params: Params["params"]) {
  const { id, screenId } = await params;
  const screen = await ctx.repo.getScreen(parseId(screenId, "screen"));
  if (!screen || screen.projectId !== parseId(id, "project")) throw new ApiError(404, "not_found", "Screen not found.");
  return screen;
}

const patchSchema = z
  .object({ name: z.string().trim().min(1).max(60).optional(), spec: screenSpecSchema.optional() })
  .refine((v) => v.name !== undefined || v.spec !== undefined, "Nothing to update.");

/** Manual edits from the properties panel. The spec is re-validated and re-normalised exactly like model output. */
export const PATCH = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const screen = await loadScreen(ctx, params);
  const body = await readJson(request, patchSchema);
  const name = body.name ?? screen.name;
  let spec = screen.spec;
  if (body.spec) {
    spec = normalizeScreen(body.spec, { slug: screen.slug, name, platform: body.spec.viewport.platform }).screen;
  } else if (spec && body.name) {
    spec = { ...spec, name };
  }
  const updated = await ctx.repo.updateScreen(screen.id, { name, spec });
  if (body.spec && updated.spec) await ctx.repo.saveEditVersion(updated);
  return NextResponse.json({ screen: updated });
});

export const DELETE = route(async (_request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const screen = await loadScreen(ctx, params);
  await ctx.repo.deleteScreen(screen.id);
  return new NextResponse(null, { status: 204 });
});
