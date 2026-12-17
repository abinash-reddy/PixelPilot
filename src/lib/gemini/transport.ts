import "server-only";
import { GoogleGenAI } from "@google/genai";
import { GeminiError } from "./errors";

export interface JsonRequest {
  stage: string;
  model: string;
  system: string;
  input: string;
  schema: Record<string, unknown>;
  signal: AbortSignal;
}

export interface ImageRequest {
  model: string;
  prompt: string;
  aspectRatio: string;
  signal: AbortSignal;
}

export interface GeneratedImage {
  /** base64 */
  data: string;
  mimeType: string;
}

/**
 * The only seam between the app and the Gemini SDK. Everything above it
 * (retries, validation, prompts) is transport-agnostic and unit-testable.
 */
export interface GeminiTransport {
  generateJson(request: JsonRequest): Promise<string>;
  generateImage(request: ImageRequest): Promise<GeneratedImage>;
}

/** Real transport: official @google/genai SDK, Interactions API, stateless (`store: false`). */
export class GoogleGenAITransport implements GeminiTransport {
  private readonly client: GoogleGenAI;

  constructor(apiKey: string) {
    if (!apiKey) throw new GeminiError("not_configured");
    this.client = new GoogleGenAI({ apiKey });
  }

  async generateJson(request: JsonRequest): Promise<string> {
    const interaction = await this.client.interactions.create(
      {
        model: request.model,
        input: request.input,
        system_instruction: request.system,
        response_format: { type: "text", mime_type: "application/json", schema: request.schema },
        store: false,
      },
      // Retries are handled by GeminiService so that they are bounded, logged and cancellable.
      { signal: request.signal, retries: { strategy: "none" } },
    );
    const text = interaction.output_text;
    if (!text || !text.trim()) {
      throw new GeminiError(
        interaction.status === "failed" || interaction.status === "incomplete" ? "blocked" : "invalid_output",
        `empty output (status: ${interaction.status ?? "unknown"})`,
      );
    }
    return text;
  }

  async generateImage(request: ImageRequest): Promise<GeneratedImage> {
    const interaction = await this.client.interactions.create(
      {
        model: request.model,
        input: request.prompt,
        response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: request.aspectRatio as "1:1" },
        store: false,
      },
      { signal: request.signal, retries: { strategy: "none" } },
    );
    const image = interaction.output_image;
    if (!image?.data) throw new GeminiError("invalid_output", "the image model returned no image data");
    return { data: image.data, mimeType: image.mime_type || "image/jpeg" };
  }
}
