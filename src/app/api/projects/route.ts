import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, requireUser, route } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api";
import { promptInputSchema } from "@/lib/schemas/design";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const { repo } = await requireUser();
  return NextResponse.json({ projects: await repo.listProjects() });
});

const createSchema = z.object({
  prompt: promptInputSchema,
  name: z.string().trim().min(1).max(120).optional(),
});

/** Creates the project and stores the original prompt. Generation is started separately so it can be retried. */
export const POST = route(async (request: Request) => {
  const ctx = await requireUser();
  const limit = rateLimit(`create:${ctx.userId}`, 10, 60_000);
  if (!limit.allowed) throw new ApiError(429, "rate_limited", `Too many new projects. Try again in ${limit.retryAfterSeconds}s.`, { retryAfter: limit.retryAfterSeconds });
  const body = await readJson(request, createSchema);
  const project = await ctx.repo.createProject({ name: body.name ?? "Untitled project" });
  await ctx.repo.addPrompt({ projectId: project.id, kind: "initial", content: body.prompt });
  return NextResponse.json({ project }, { status: 201 });
});
