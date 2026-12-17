import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, enforceAiLimits, parseId, pipelineContext, readJson, requireUser, route } from "@/lib/api";
import { generateAsset } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  prompt: z.string().trim().min(3).max(400),
  aspectRatio: z.enum(["1:1", "4:3", "3:4", "16:9", "9:16"]).default("4:3"),
  force: z.boolean().optional(),
});

/** Generate (or reuse) one image asset for a project. */
export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const id = parseId((await params).id, "project");
  if (!(await ctx.repo.getProject(id))) throw new ApiError(404, "not_found", "Project not found.");
  const body = await readJson(request, schema);
  await enforceAiLimits(ctx, { burst: 30 });
  const result = await generateAsset({ ...pipelineContext(ctx, id), signal: request.signal }, { subject: body.prompt, aspectRatio: body.aspectRatio, force: body.force });
  return NextResponse.json(result);
});
