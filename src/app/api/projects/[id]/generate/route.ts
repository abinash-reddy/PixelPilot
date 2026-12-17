import { ApiError, enforceAiLimits, maybeSeedLocal, parseId, pipelineContext, requireUser, route, streamPipeline } from "@/lib/api";
import { runGeneration } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: Promise<{ id: string }> };

/** Runs (or resumes) the full generation pipeline and streams stage events as NDJSON. */
export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const id = parseId((await params).id, "project");
  const body = (await request.json().catch(() => null)) as { seedBundle?: unknown } | null;
  maybeSeedLocal(ctx, id, body?.seedBundle);
  const project = await ctx.repo.getProject(id);
  if (!project) throw new ApiError(404, "not_found", "Project not found.");
  await enforceAiLimits(ctx, { burst: 6 });
  const base = pipelineContext(ctx, id); // throws not_configured before the stream starts
  return streamPipeline(request, (emit, signal) => runGeneration({ ...base, emit, signal }));
});
