import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, parseId, readJson, requireUser, route } from "@/lib/api";
import { normalizeTokens } from "@/lib/gemini/normalize";
import { designTokensSchema } from "@/lib/schemas/design";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const id = parseId((await params).id, "project");
  if (!(await repo.getProject(id))) throw new ApiError(404, "not_found", "Project not found.");
  return NextResponse.json({ versions: await repo.listDesignSystems(id) });
});

const schema = z.object({ tokens: designTokensSchema, label: z.string().trim().max(120).optional(), enforceContrast: z.boolean().optional() });

/** Manual token edit (or restore of an earlier version): validated, stored as a new current version. */
export const PUT = route(async (request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const id = parseId((await params).id, "project");
  if (!(await repo.getProject(id))) throw new ApiError(404, "not_found", "Project not found.");
  const body = await readJson(request, schema);
  const tokens = body.enforceContrast === false ? body.tokens : normalizeTokens(body.tokens);
  const label = body.label ?? "Manual edit";
  // Bursts of manual edits collapse into one version; restores and named saves always create a new one.
  return NextResponse.json({ designSystem: await repo.saveDesignSystem(id, tokens, label, label === "Manual edit" ? 5 * 60_000 : undefined) });
});
