import "server-only";
import { getGeminiConfig } from "@/lib/env";
import { createLogger } from "@/lib/logger";
import { GeminiError } from "./errors";
import { GeminiService } from "./service";
import { GroqTransport } from "./groq-transport";
import { GoogleGenAITransport, type GeminiTransport } from "./transport";

let cached: { key: string; service: GeminiService } | null = null;

/**
 * Automated end-to-end tests run the dev server with PIXELPILOT_E2E_FIXTURES=1 so
 * the UI can be exercised without calling Gemini. The switch is ignored in
 * production builds, where the real SDK transport is the only option.
 */
function fixturesEnabled(): boolean {
  return process.env.PIXELPILOT_E2E_FIXTURES === "1" && process.env.NODE_ENV !== "production";
}

/** Server-only accessor. Throws GeminiError("not_configured") when the selected text provider has no API key. */
export function getGeminiService(): GeminiService {
  const config = getGeminiConfig();
  const fixtures = fixturesEnabled();
  const textKey = config.textProvider === "groq" ? config.groqApiKey : config.apiKey;
  if (!textKey && !fixtures) throw new GeminiError("not_configured");
  const key = JSON.stringify({ ...config, fixtures });
  if (!cached || cached.key !== key) {
    let transport: GeminiTransport;
    if (fixtures) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- keep test fixtures out of the production module graph
      const { FixtureTransport } = require("./testing/fixture-transport") as typeof import("./testing/fixture-transport");
      createLogger("gemini").warn("FIXTURE TRANSPORT ACTIVE — Gemini is NOT being called (PIXELPILOT_E2E_FIXTURES=1)");
      transport = new FixtureTransport({ delayMs: Number(process.env.PIXELPILOT_E2E_DELAY_MS ?? 150) });
    } else if (config.textProvider === "groq") {
      transport = new GroqTransport(config.groqApiKey, config.apiKey ? new GoogleGenAITransport(config.apiKey) : null);
    } else {
      transport = new GoogleGenAITransport(config.apiKey);
    }
    cached = { key, service: new GeminiService(transport, fixtures ? { ...config, imageEnabled: true } : config) };
  }
  return cached.service;
}

export function isGeminiConfigured(): boolean {
  const config = getGeminiConfig();
  return Boolean(config.textProvider === "groq" ? config.groqApiKey : config.apiKey) || fixturesEnabled();
}

/** True when the dev-only fixture transport is replacing the real provider (never in production). */
export function isFixtureMode(): boolean {
  return fixturesEnabled();
}
