import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getGeminiConfig, getRateLimits } from "@/lib/env";
import { getGeminiService } from "@/lib/gemini";
import { GeminiError } from "@/lib/gemini/errors";
import type { GeminiService } from "@/lib/gemini/service";
import { createLogger } from "@/lib/logger";
import { PipelineError, type PipelineContext } from "@/lib/pipeline";
import { rateLimit } from "@/lib/rate-limit";
import { getLocalRepo, LOCAL_USER_ID, seedLocalBundle } from "@/lib/repo/local";
import { SupabaseRepo } from "@/lib/repo/supabase";
import { RepoError, type Repo } from "@/lib/repo/types";
import { getSessionUser } from "@/lib/supabase/server";
import type { PipelineEvent, ProjectBundle } from "@/lib/types";

const log = createLogger("api");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const uuidSchema = z.uuid();

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { code: error.code, message: error.message, ...error.extra } }, { status: error.status, headers: error.status === 429 && error.extra?.retryAfter ? { "Retry-After": String(error.extra.retryAfter) } : undefined });
  }
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: error.issues[0]?.message ?? "Invalid request", issues: error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })) } },
      { status: 400 },
    );
  }
  if (error instanceof PipelineError) {
    const status = error.cause instanceof GeminiError ? error.cause.httpStatus : 400;
    return NextResponse.json({ error: { code: error.code, stage: error.stage, message: error.userMessage, retryable: error.retryable } }, { status });
  }
  if (error instanceof GeminiError) {
    return NextResponse.json({ error: { code: error.code, message: error.userMessage } }, { status: error.httpStatus });
  }
  if (error instanceof RepoError) {
    const status = { not_found: 404, conflict: 409, forbidden: 403, storage: 502, database: 500 }[error.code];
    if (status >= 500) log.error("repository error", { detail: error.message });
    return NextResponse.json({ error: { code: error.code, message: status === 404 ? "Not found" : status >= 500 ? "The database request failed. Try again." : error.message } }, { status });
  }
  log.error("unhandled error", { detail: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
  return NextResponse.json({ error: { code: "internal", message: "Unexpected server error." } }, { status: 500 });
}

export interface AuthedContext {
  repo: Repo;
  userId: string;
}

/** Resolve the signed-in user or fall back to the local workspace repo when Supabase is not configured. */
export async function requireUser(): Promise<AuthedContext> {
  const { supabase, user } = await getSessionUser();
  if (!supabase) return { repo: getLocalRepo(), userId: LOCAL_USER_ID };
  if (!user) throw new ApiError(401, "unauthorized", "Sign in to continue.");
  return { repo: new SupabaseRepo(supabase, user.id), userId: user.id };
}

/** Wrap a route handler with uniform error handling. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function maybeSeedLocal(ctx: AuthedContext, projectId: string, seedBundle: unknown): void {
  if (ctx.userId !== LOCAL_USER_ID || !seedBundle || typeof seedBundle !== "object") return;
  const candidate = seedBundle as ProjectBundle;
  if (candidate.project?.id === projectId) seedLocalBundle(candidate);
}

const MAX_BODY_BYTES = 2_000_000;

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, "payload_too_large", "Request body is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new ApiError(413, "payload_too_large", "Request body is too large.");
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON.");
  }
  return schema.parse(body);
}

export function parseId(value: string, what = "id"): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(404, "not_found", `Unknown ${what}.`);
  return parsed.data;
}

/** Burst limit (memory) + durable hourly limit (Postgres) for anything that calls Gemini. */
export async function enforceAiLimits(ctx: AuthedContext, options: { burst?: number; countsAsRun?: boolean } = {}) {
  const burst = rateLimit(`ai:${ctx.userId}`, options.burst ?? 20, 60_000);
  if (!burst.allowed) {
    throw new ApiError(429, "rate_limited", `Too many requests. Try again in ${burst.retryAfterSeconds}s.`, { retryAfter: burst.retryAfterSeconds });
  }
  if (options.countsAsRun !== false) {
    const { generationsPerHour } = getRateLimits();
    const recent = await ctx.repo.countRunsSince(new Date(Date.now() - 3_600_000).toISOString());
    if (recent >= generationsPerHour) {
      throw new ApiError(429, "hourly_limit", `You have reached the limit of ${generationsPerHour} AI runs per hour. Try again later.`, { retryAfter: 600 });
    }
  }
}

export function pipelineContext(ctx: AuthedContext, projectId: string, extra: Partial<PipelineContext> = {}): PipelineContext {
  const gemini: GeminiService = getGeminiService();
  return { repo: ctx.repo, gemini, projectId, concurrency: getGeminiConfig().concurrency, ...extra };
}

/**
 * Stream pipeline events to the client as NDJSON. Closing the connection
 * (client-side cancel) aborts the in-flight Gemini calls via the signal.
 */
export function streamPipeline(request: Request, run: (emit: (event: PipelineEvent) => void, signal: AbortSignal) => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let finished = false;
      const emit = (event: PipelineEvent) => {
        if (event.type === "done") finished = true;
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await run(emit, abort.signal);
        if (!finished) emit({ type: "done", status: "succeeded" });
      } catch (error) {
        // The run tracker already reported stage failures; this covers errors raised before a run started.
        if (!finished) {
          const pipelineError = error instanceof PipelineError ? error : null;
          const gemini = error instanceof GeminiError ? error : null;
          if (!pipelineError && !gemini) log.error("stream failed", { detail: error instanceof Error ? error.message : String(error) });
          emit({
            type: "error",
            stage: pipelineError?.stage ?? "setup",
            code: pipelineError?.code ?? gemini?.code ?? "internal",
            message: pipelineError?.userMessage ?? gemini?.userMessage ?? "Unexpected server error.",
            retryable: pipelineError?.retryable ?? true,
          });
          emit({ type: "done", status: "failed" });
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
