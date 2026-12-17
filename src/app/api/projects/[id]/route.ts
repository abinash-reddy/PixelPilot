import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, parseId, readJson, requireUser, route } from "@/lib/api";
import type { ProjectBundle } from "@/lib/types";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const id = parseId((await params).id, "project");
  const project = await repo.getProject(id);
  if (!project) throw new ApiError(404, "not_found", "Project not found.");
  const [prompts, uxPlan, designSystem, screens, assets, runs] = await Promise.all([
    repo.listPrompts(id), repo.getUxPlan(id), repo.getDesignSystem(id), repo.listScreens(id), repo.listAssets(id), repo.listRuns(id, 15),
  ]);
  const bundle: ProjectBundle = { project, prompts, uxPlan, designSystem, screens, assets, runs };
  return NextResponse.json(bundle);
});

const patchSchema = z.object({ name: z.string().trim().min(1, "Give the project a name.").max(120) });

export const PATCH = route(async (request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const id = parseId((await params).id, "project");
  const body = await readJson(request, patchSchema);
  return NextResponse.json({ project: await repo.updateProject(id, { name: body.name }) });
});

export const DELETE = route(async (_request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  await repo.deleteProject(parseId((await params).id, "project"));
  return new NextResponse(null, { status: 204 });
});
