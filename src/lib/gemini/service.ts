import { z } from "zod";
import { createLogger } from "@/lib/logger";
import {
  critiqueSchema, designTokensSchema, refinementPlanSchema, requirementsSchema, screenSpecSchema, uxPlanSchema,
  type Critique, type DesignTokens, type RefinementPlan, type Requirements, type ScreenSpec, type SitemapNode, type UxPlan,
} from "@/lib/schemas/design";
import { GeminiError, classifyGeminiError } from "./errors";
import { normalizeScreen, normalizeTokens, normalizeUxPlan } from "./normalize";
import * as prompts from "./prompts";
import type { GeminiTransport, GeneratedImage } from "./transport";
import { toWireSchema } from "./wire-schema";

export interface GeminiServiceConfig {
  textModel: string;
  imageModel: string;
  imageEnabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  /** Base delay for exponential backoff. Overridable for tests. */
  backoffMs?: number;
}

export interface CallOptions {
  signal?: AbortSignal;
}

const log = createLogger("gemini");

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new GeminiError("aborted"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new GeminiError("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Models often write `null` for "not applicable". Our schemas model that as an absent key, so nulls are dropped before validation. */
function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((item) => item !== null).map(stripNulls);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) if (item !== null) out[key] = stripNulls(item);
    return out;
  }
  return value;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return stripNulls(JSON.parse(trimmed));
}

/** Extra waits allowed per call when the provider states exactly how long to wait (per-minute token limits). */
const MAX_RATE_LIMIT_WAITS = 8;

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

/**
 * Centralised Gemini access. Every model call in the product goes through
 * `structured()` (JSON + Zod validation + bounded retries + timeout) or
 * `generateImage()`.
 */
export class GeminiService {
  private readonly wireSchemas = new Map<z.ZodType, Record<string, unknown>>();

  constructor(
    private readonly transport: GeminiTransport,
    readonly config: GeminiServiceConfig,
  ) {}

  private wire(schema: z.ZodType) {
    let cached = this.wireSchemas.get(schema);
    if (!cached) {
      cached = toWireSchema(schema);
      this.wireSchemas.set(schema, cached);
    }
    return cached;
  }

  /** Run `task` with a per-attempt timeout that also honours the caller's abort signal. */
  private async withTimeout<T>(signal: AbortSignal | undefined, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (signal?.aborted) throw new GeminiError("aborted");
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      // Race as well, so a transport that ignores the signal cannot hang the pipeline.
      return await Promise.race([
        task(controller.signal),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(new GeminiError(timedOut ? "timeout" : "aborted")), { once: true });
        }),
      ]);
    } catch (error) {
      throw classifyGeminiError(error, { timedOut, aborted: !timedOut && Boolean(signal?.aborted) });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  /**
   * Structured generation: wire schema → model → JSON.parse → Zod.
   * Retries transient failures with exponential backoff, and retries once more
   * with the validation errors fed back when the output does not validate.
   */
  async structured<S extends z.ZodType>(
    stage: string,
    schema: S,
    prompt: prompts.StagePrompt,
    options: CallOptions = {},
  ): Promise<z.output<S>> {
    const attempts = this.config.maxRetries + 1;
    const backoff = this.config.backoffMs ?? 1200;
    let lastError: GeminiError | undefined;
    let repairHint = "";
    let rateLimitWaits = 0;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = Date.now();
      try {
        const text = await this.withTimeout(options.signal, (signal) =>
          this.transport.generateJson({
            stage,
            model: this.config.textModel,
            system: prompt.system,
            input: prompt.input + repairHint,
            schema: this.wire(schema),
            signal,
          }),
        );

        let parsed: unknown;
        try {
          parsed = extractJson(text);
        } catch {
          throw new GeminiError("invalid_output", "response was not valid JSON");
        }
        const result = schema.safeParse(parsed);
        if (!result.success) {
          const issues = describeIssues(result.error);
          repairHint = `\n\nYour previous answer was rejected by validation: ${issues}. Return corrected JSON that fixes these problems.`;
          throw new GeminiError("invalid_output", issues);
        }
        log.info("stage ok", { stage, model: this.config.textModel, attempt, ms: Date.now() - started, chars: text.length });
        return result.data;
      } catch (error) {
        lastError = classifyGeminiError(error);
        log.warn("stage attempt failed", {
          stage, attempt, of: attempts, code: lastError.code, status: lastError.status, detail: lastError.detail?.slice(0, 300), ms: Date.now() - started,
        });
        // A throttle with an explicit "retry in N s" is the provider pacing us, not a failure: wait it out
        // without spending one of the ordinary retries — but only a bounded number of times.
        const paced = lastError.code === "rate_limited" && Boolean(lastError.retryAfterMs) && rateLimitWaits < MAX_RATE_LIMIT_WAITS;
        if (!lastError.retryable || (attempt === attempts && !paced)) break;
        if (paced) {
          rateLimitWaits += 1;
          attempt -= 1;
        }
        const exponential = Math.min(15_000, backoff * 2 ** (attempt - 1)) * (0.75 + Math.random() * 0.5);
        // When the provider says how long to wait (rate limits), honour it — capped so a stage cannot stall for minutes.
        const requested = lastError.retryAfterMs ? Math.min(65_000, lastError.retryAfterMs + 500) : 0;
        const wait = lastError.code === "invalid_output" ? 0 : Math.max(exponential, requested);
        if (wait > 0) await sleep(wait, options.signal);
      }
    }
    log.error("stage failed", { stage, code: lastError?.code, detail: lastError?.detail?.slice(0, 300) });
    throw lastError ?? new GeminiError("unknown");
  }

  // ── Stage 1 ────────────────────────────────────────────────────────────────
  analyzeRequirements(userPrompt: string, options?: CallOptions): Promise<Requirements> {
    return this.structured("analyze", requirementsSchema, prompts.analyzePrompt(userPrompt), options);
  }

  // ── Stage 2 ────────────────────────────────────────────────────────────────
  async planUx(requirements: Requirements, options?: CallOptions): Promise<UxPlan> {
    return normalizeUxPlan(await this.structured("ux-plan", uxPlanSchema, prompts.uxPlanPrompt(requirements), options));
  }

  // ── Stage 3 ────────────────────────────────────────────────────────────────
  async generateDesignSystem(requirements: Requirements, uxPlan: UxPlan, options?: CallOptions): Promise<DesignTokens> {
    return normalizeTokens(
      await this.structured("design-system", designTokensSchema, prompts.designSystemPrompt(requirements, uxPlan), options),
    );
  }

  // ── Stage 4 ────────────────────────────────────────────────────────────────
  async generateWireframe(
    args: { requirements: Requirements; uxPlan: UxPlan; node: SitemapNode },
    options?: CallOptions,
  ): Promise<ScreenSpec> {
    const spec = await this.structured(`wireframe:${args.node.slug}`, screenSpecSchema, prompts.wireframePrompt(args), options);
    return this.finishScreen(spec, args.node.slug, args.node.name, args.requirements, args.uxPlan);
  }

  // ── Stage 5 ────────────────────────────────────────────────────────────────
  async generateHiFi(
    args: { requirements: Requirements; uxPlan: UxPlan; tokens: DesignTokens; wireframe: ScreenSpec },
    options?: CallOptions,
  ): Promise<ScreenSpec> {
    const spec = await this.structured(`hifi:${args.wireframe.slug}`, screenSpecSchema, prompts.hiFiPrompt(args), options);
    return this.finishScreen(spec, args.wireframe.slug, args.wireframe.name, args.requirements, args.uxPlan);
  }

  // ── Stage 6 ────────────────────────────────────────────────────────────────
  critique(
    args: { requirements: Requirements; uxPlan: UxPlan; tokens: DesignTokens; screens: ScreenSpec[] },
    options?: CallOptions,
  ): Promise<Critique> {
    return this.structured("critique", critiqueSchema, prompts.critiquePrompt(args), options);
  }

  // ── Stage 7 ────────────────────────────────────────────────────────────────
  async planRefinement(
    args: { requirements: Requirements; screens: ScreenSpec[]; instruction: string; focusSlug?: string },
    options?: CallOptions,
  ): Promise<RefinementPlan> {
    const plan = await this.structured("refine-plan", refinementPlanSchema, prompts.refinementPlanPrompt(args), options);
    // The model cannot target screens that do not exist.
    const known = new Set(args.screens.map((s) => s.slug));
    return {
      ...plan,
      designSystemInstruction: plan.designSystemInstruction?.trim() || undefined,
      screenEdits: plan.screenEdits.filter((edit) => known.has(edit.slug)),
      removeScreens: plan.removeScreens.filter((slug) => known.has(slug)),
    };
  }

  async refineScreen(
    args: { requirements: Requirements; uxPlan: UxPlan; tokens: DesignTokens; screen: ScreenSpec; instruction: string },
    options?: CallOptions,
  ): Promise<ScreenSpec> {
    const spec = await this.structured(`refine:${args.screen.slug}`, screenSpecSchema, prompts.refineScreenPrompt(args), options);
    return this.finishScreen(spec, args.screen.slug, undefined, args.requirements, args.uxPlan, [args.screen.slug]);
  }

  async refineTokens(
    args: { requirements: Requirements; tokens: DesignTokens; instruction: string },
    options?: CallOptions,
  ): Promise<DesignTokens> {
    return normalizeTokens(await this.structured("refine-tokens", designTokensSchema, prompts.refineTokensPrompt(args), options));
  }

  private finishScreen(
    spec: ScreenSpec,
    slug: string,
    name: string | undefined,
    requirements: Requirements,
    uxPlan: UxPlan,
    extraSlugs: string[] = [],
  ): ScreenSpec {
    const { screen, unsupported } = normalizeScreen(spec, {
      slug,
      name,
      platform: requirements.platform,
      knownSlugs: [...uxPlan.sitemap.map((s) => s.slug), ...extraSlugs],
    });
    if (unsupported.length) log.warn("unsupported component types generated", { slug, types: unsupported });
    return screen;
  }

  // ── Images ─────────────────────────────────────────────────────────────────
  async generateImage(
    args: { subject: string; aspectRatio: string; requirements?: Requirements | null; tokens?: DesignTokens | null },
    options: CallOptions = {},
  ): Promise<GeneratedImage & { prompt: string }> {
    if (!this.config.imageEnabled) throw new GeminiError("not_configured", "image generation is disabled (GEMINI_IMAGE_ENABLED=false)");
    const prompt = prompts.buildImagePrompt(args);
    const attempts = Math.min(2, this.config.maxRetries + 1);
    let lastError: GeminiError | undefined;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = Date.now();
      try {
        const image = await this.withTimeout(options.signal, (signal) =>
          this.transport.generateImage({ model: this.config.imageModel, prompt, aspectRatio: args.aspectRatio, signal }),
        );
        log.info("image ok", { model: this.config.imageModel, attempt, ms: Date.now() - started });
        return { ...image, prompt };
      } catch (error) {
        lastError = classifyGeminiError(error);
        log.warn("image attempt failed", { attempt, code: lastError.code, status: lastError.status, detail: lastError.detail?.slice(0, 300) });
        if (!lastError.retryable || lastError.code === "invalid_output" || attempt === attempts) break;
        await sleep((this.config.backoffMs ?? 1200) * attempt, options.signal);
      }
    }
    throw lastError ?? new GeminiError("unknown");
  }
}
