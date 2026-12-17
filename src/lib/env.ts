import "server-only";

const int = (value: string | undefined, fallback: number, min: number, max: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

export type TextProvider = "gemini" | "groq";

/**
 * Server-side configuration. Read lazily so builds succeed without secrets.
 *
 * Text can come from Gemini (default) or Groq; images always come from Gemini
 * because Groq hosts no image-generation models. AI_TEXT_PROVIDER picks
 * explicitly; otherwise Gemini is used when its key is set, else Groq.
 */
export function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const groqApiKey = process.env.GROQ_API_KEY?.trim() || "";
  const requested = process.env.AI_TEXT_PROVIDER?.trim().toLowerCase();
  const textProvider: TextProvider = requested === "groq" || requested === "gemini" ? requested : !apiKey && groqApiKey ? "groq" : "gemini";
  const geminiTextModel = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash";
  const groqTextModel = process.env.GROQ_TEXT_MODEL?.trim() || "openai/gpt-oss-120b";
  return {
    textProvider,
    apiKey,
    groqApiKey,
    textModel: textProvider === "groq" ? groqTextModel : geminiTextModel,
    imageModel: process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-3.1-flash-lite-image",
    // Images need a Gemini key whichever provider writes the text.
    imageEnabled: (process.env.GEMINI_IMAGE_ENABLED ?? "true").toLowerCase() !== "false" && Boolean(apiKey),
    timeoutMs: int(process.env.GEMINI_TIMEOUT_MS, 90_000, 5_000, 280_000),
    maxRetries: int(process.env.GEMINI_MAX_RETRIES, 2, 0, 5),
    concurrency: int(process.env.GEMINI_CONCURRENCY, textProvider === "groq" ? 1 : 3, 1, 8),
  };
}

export function getRateLimits() {
  return { generationsPerHour: int(process.env.RATE_LIMIT_GENERATIONS_PER_HOUR, 20, 1, 1000) };
}

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  return { url, key, configured: Boolean(url && key) };
}
