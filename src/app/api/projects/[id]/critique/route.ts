import { enforceAiLimits, maybeSeedLocal, parseId, pipelineContext, requireUser, route, streamPipeline } from "@/lib/api";
import { runCritique } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
type Params = { params: Promise<{ id: string }> };

export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const id = parseId((await params).id, "project");
  const body = (await request.json().catch(() => null)) as { seedBundle?: unknown } | null;
  maybeSeedLocal(ctx, id, body?.seedBundle);
  await enforceAiLimits(ctx);
  const base = pipelineContext(ctx, id);
  return streamPipeline(request, (emit, signal) => runCritique({ ...base, emit, signal }));
});
