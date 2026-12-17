export type GeminiErrorCode =
  | "not_configured"
  | "auth"
  | "quota"
  | "rate_limited"
  | "timeout"
  | "unavailable"
  | "bad_request"
  | "model_not_found"
  | "invalid_output"
  | "blocked"
  | "aborted"
  | "unknown";

const USER_MESSAGES: Record<GeminiErrorCode, string> = {
  not_configured: "No AI provider is configured on the server. Set GEMINI_API_KEY (or GROQ_API_KEY) and restart.",
  auth: "The AI provider rejected the API key. Check the key and its permissions.",
  quota: "The quota for this API key is exhausted. Try again later or raise the quota.",
  rate_limited: "The AI provider is rate limiting requests right now. Wait a moment and retry.",
  timeout: "The model took too long to respond. Retry this stage.",
  unavailable: "The AI provider is temporarily unavailable. Retry in a moment.",
  bad_request: "The AI provider rejected the request. The configured model may not support this feature.",
  model_not_found: "The configured model was not found. Check the text and image model settings.",
  invalid_output: "The model returned a response that did not match the expected structure.",
  blocked: "The model declined to generate this content.",
  aborted: "Generation was cancelled.",
  unknown: "Unexpected error while calling the AI provider.",
};

const RETRYABLE: ReadonlySet<GeminiErrorCode> = new Set(["rate_limited", "timeout", "unavailable", "invalid_output"]);

export class GeminiError extends Error {
  readonly code: GeminiErrorCode;
  readonly status?: number;
  readonly retryable: boolean;
  readonly userMessage: string;
  readonly detail?: string;
  /** Delay the provider asked for before retrying (rate limits). */
  retryAfterMs?: number;

  constructor(code: GeminiErrorCode, detail?: string, status?: number) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "GeminiError";
    this.code = code;
    this.status = status;
    this.detail = detail;
    this.retryable = RETRYABLE.has(code);
    this.userMessage = USER_MESSAGES[code];
  }

  /** HTTP status our own API should answer with. */
  get httpStatus(): number {
    switch (this.code) {
      case "not_configured":
      case "unavailable":
        return 503;
      case "quota":
      case "rate_limited":
        return 429;
      case "timeout":
        return 504;
      case "aborted":
        return 499;
      case "blocked":
        return 422;
      default:
        return 502;
    }
  }
}

function readField(source: unknown, ...path: string[]): unknown {
  let current: unknown = source;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Map anything thrown by the SDK / fetch into a GeminiError. */
export function classifyGeminiError(error: unknown, context: { timedOut?: boolean; aborted?: boolean } = {}): GeminiError {
  if (error instanceof GeminiError) return error;
  if (context.timedOut) return new GeminiError("timeout");
  if (context.aborted) return new GeminiError("aborted");

  const name = String(readField(error, "name") ?? "");
  const message = String(readField(error, "message") ?? error ?? "").slice(0, 500);
  const statusRaw = readField(error, "status") ?? readField(error, "statusCode");
  const status = typeof statusRaw === "number" ? statusRaw : undefined;
  const apiCode = String(
    readField(error, "error", "error", "code") ?? readField(error, "error", "code") ?? readField(error, "code") ?? "",
  ).toLowerCase();
  const haystack = `${apiCode} ${message}`.toLowerCase();

  if (name === "AbortError" || name === "TimeoutError" || /aborted|abort/.test(name.toLowerCase())) {
    return new GeminiError(name === "TimeoutError" ? "timeout" : "aborted", message, status);
  }
  if (status === 401 || status === 403 || apiCode === "authentication" || apiCode === "permission_denied" || /api key not valid|api_key_invalid/.test(haystack)) {
    return new GeminiError("auth", message, status);
  }
  if (status === 402 || apiCode === "payment_required" || apiCode === "quota_exceeded") return new GeminiError("quota", message, status);
  if (status === 429) {
    // Per-minute throttling is worth retrying; an exhausted daily/billing quota is not.
    // URLs are stripped first: providers append "…/settings/billing" upgrade links to ordinary per-minute throttling.
    const exhausted = /quota_exceeded|per day|perday|daily|\(tpd\)|\(rpd\)|free_tier.*limit: 0|limit: 0\b/.test(haystack.replace(/https?:\/\/\S+/g, ""));
    const limited = new GeminiError(exhausted ? "quota" : "rate_limited", message, status);
    const retryAfter = readField(error, "retryAfterMs");
    if (typeof retryAfter === "number" && retryAfter > 0) limited.retryAfterMs = retryAfter;
    return limited;
  }
  if (status === 404 || apiCode === "not_found") return new GeminiError("model_not_found", message, status);
  if (status === 400 || apiCode === "invalid_request") return new GeminiError("bad_request", message, status);
  if (status === 408 || status === 504 || apiCode === "deadline_exceeded") return new GeminiError("timeout", message, status);
  if ((status && status >= 500) || apiCode === "service_unavailable" || apiCode === "api_error") {
    return new GeminiError("unavailable", message, status);
  }
  if (/fetch failed|econnreset|enotfound|etimedout|network|socket/.test(haystack)) return new GeminiError("unavailable", message, status);
  return new GeminiError("unknown", message, status);
}
