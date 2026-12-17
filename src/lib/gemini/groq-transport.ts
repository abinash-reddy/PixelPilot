import "server-only";
import { GeminiError } from "./errors";
import type { GeminiTransport, GeneratedImage, ImageRequest, JsonRequest } from "./transport";

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Thrown shape understood by `classifyGeminiError` (status, API code, retry delay). */
function httpError(status: number, message: string, code: string, retryAfterMs?: number): Error {
  return Object.assign(new Error(message), { status, code, retryAfterMs });
}

function parseRetryAfter(response: Response, message: string): number | undefined {
  const header = Number.parseFloat(response.headers.get("retry-after") ?? "");
  if (Number.isFinite(header) && header > 0) return Math.ceil(header * 1000);
  const hinted = /try again in (?:(\d+)m)?([\d.]+)s/i.exec(message);
  if (hinted) return Math.ceil((Number(hinted[1] ?? 0) * 60 + Number(hinted[2])) * 1000);
  return undefined;
}

/**
 * Alternative TEXT provider: Groq's OpenAI-compatible chat completions API.
 *
 * Groq hosts no image-generation models, so image requests are delegated to
 * the transport passed as `images` (Gemini) or fail with a clear error.
 * Output is requested as JSON constrained by the same schema Gemini receives,
 * and — like every provider — is still validated with Zod by GeminiService.
 */
export class GroqTransport implements GeminiTransport {
  /** Set when the model rejects `json_schema`; we then ask for a plain JSON object and describe the schema in the prompt. */
  private schemaUnsupported = false;

  constructor(
    private readonly apiKey: string,
    private readonly images: GeminiTransport | null = null,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    if (!apiKey) throw new GeminiError("not_configured", "GROQ_API_KEY is missing");
  }

  async generateJson(request: JsonRequest): Promise<string> {
    try {
      return await this.complete(request, !this.schemaUnsupported);
    } catch (error) {
      const unsupported =
        !this.schemaUnsupported &&
        (error as { status?: number }).status === 400 &&
        /json_schema|response_format|schema/i.test(String((error as Error).message)) &&
        (error as { code?: string }).code !== "json_validate_failed";
      if (!unsupported) throw error;
      this.schemaUnsupported = true;
      return this.complete(request, false);
    }
  }

  private async complete(request: JsonRequest, useSchema: boolean): Promise<string> {
    const system = useSchema
      ? `${request.system}\n\nRespond with a single JSON object only.`
      : `${request.system}\n\nRespond with a single JSON object only, matching this JSON Schema exactly:\n${JSON.stringify(request.schema)}`;
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: request.input },
      ],
      response_format: useSchema ? { type: "json_schema", json_schema: { name: "output", schema: request.schema } } : { type: "json_object" },
      max_completion_tokens: 12_000,
    };
    // Reasoning models: structure-following work does not need long deliberation.
    if (request.model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";

    const response = await this.fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: request.signal,
      cache: "no-store",
    });

    const raw = await response.text();
    let payload: { error?: { message?: string; code?: string; type?: string }; choices?: { message?: { content?: string | null }; finish_reason?: string }[] } = {};
    try {
      payload = JSON.parse(raw);
    } catch {
      /* non-JSON body: handled below */
    }

    if (!response.ok) {
      const message = payload.error?.message ?? raw.slice(0, 300) ?? `HTTP ${response.status}`;
      const code = payload.error?.code ?? payload.error?.type ?? "";
      // The model produced JSON that violates the schema: worth another attempt, not a configuration error.
      if (code === "json_validate_failed") throw new GeminiError("invalid_output", message.slice(0, 300), response.status);
      throw httpError(response.status, message, code, response.status === 429 ? parseRetryAfter(response, message) : undefined);
    }

    const choice = payload.choices?.[0];
    const text = choice?.message?.content;
    if (!text || !text.trim()) {
      throw new GeminiError(choice?.finish_reason === "content_filter" ? "blocked" : "invalid_output", `empty output (finish_reason: ${choice?.finish_reason ?? "unknown"})`);
    }
    if (choice?.finish_reason === "length") throw new GeminiError("invalid_output", "the response was cut off before the JSON was complete");
    return text;
  }

  generateImage(request: ImageRequest): Promise<GeneratedImage> {
    if (!this.images) {
      return Promise.reject(new GeminiError("not_configured", "Groq has no image-generation models; set GEMINI_API_KEY to enable images"));
    }
    return this.images.generateImage(request);
  }
}
