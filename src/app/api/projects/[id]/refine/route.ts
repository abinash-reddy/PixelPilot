import { z } from "zod";
import { enforceAiLimits, maybeSeedLocal, parseId, pipelineContext, readJson, requireUser, route, streamPipeline } from "@/lib/api";
import { runRefinement } from "@/lib/pipeline";
import { instructionInputSchema } from "@/lib/schemas/design";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: Promise<{ id: string }> };

const schema = z.object({ instruction: instructionInputSchema, focusScreenId: z.uuid().optional(), seedBundle: z.unknown().optional() });

export const POST = route(async (request: Request, { params }: Params) => {
  const ctx = await requireUser();
  const id = parseId((await params).id, "project");
  const body = await readJson(request, schema);
  maybeSeedLocal(ctx, id, body.seedBundle);
  await enforceAiLimits(ctx);
  const base = pipelineContext(ctx, id);
  return streamPipeline(request, (emit, signal) => runRefinement({ ...base, emit, signal }, body));
});
