import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, parseId, readJson, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string; screenId: string }> };

export const GET = route(async (_request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const { id, screenId } = await params;
  const screen = await repo.getScreen(parseId(screenId, "screen"));
  if (!screen || screen.projectId !== parseId(id, "project")) throw new ApiError(404, "not_found", "Screen not found.");
  return NextResponse.json({ versions: await repo.listScreenVersions(screen.id) });
});

const schema = z.object({ versionId: z.uuid() });

/** Restore a previous version. Restoring is itself recorded as a new version, so it can be undone. */
export const POST = route(async (request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const { id, screenId } = await params;
  const screen = await repo.getScreen(parseId(screenId, "screen"));
  if (!screen || screen.projectId !== parseId(id, "project")) throw new ApiError(404, "not_found", "Screen not found.");
  const body = await readJson(request, schema);
  const version = await repo.getScreenVersion(body.versionId);
  if (!version || version.screenId !== screen.id) throw new ApiError(404, "not_found", "Version not found.");
  const updated = await repo.updateScreen(screen.id, {
    spec: { ...version.spec, slug: screen.slug }, wireframeSpec: version.wireframeSpec ?? screen.wireframeSpec, name: version.name, status: "ready",
  });
  await repo.addScreenVersion(updated, "restore", `Restored v${version.version}`);
  return NextResponse.json({ screen: updated, versions: await repo.listScreenVersions(screen.id) });
});
