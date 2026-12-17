import { z } from "zod";
import { enforceAiLimits, maybeSeedLocal, parseId, pipelineContext, readJson, requireUser, route, streamPipeline } from "@/lib/api";
import { regenerateScreen } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: Promise<{ id: string; screenId: string }> };

const schema = z.object({ instruction: z.string().trim().max(600).optional(), seedBundle: z.unknown().optional() });

export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const { id, screenId } = await params;
  const projectId = parseId(id, "project");
  const body = await readJson(request, schema);
  maybeSeedLocal(ctx, projectId, body.seedBundle);
  await enforceAiLimits(ctx);
  const base = pipelineContext(ctx, projectId);
  return streamPipeline(request, (emit, signal) =>
    regenerateScreen({ ...base, emit, signal }, { screenId: parseId(screenId, "screen"), instruction: body.instruction || undefined }),
  );
});
