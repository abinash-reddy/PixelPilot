// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Gemini API integration: verifies the exact request the app sends through the
 * official @google/genai SDK (Interactions API) and how it reads the response.
 * The SDK's network layer is replaced; everything on our side is real.
 */
const create = vi.fn();
const constructed: unknown[] = [];

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create };
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

import { GoogleGenAITransport } from "@/lib/gemini/transport";

beforeEach(() => {
  create.mockReset();
  constructed.length = 0;
});

describe("GoogleGenAITransport", () => {
  it("requires an API key", () => {
    expect(() => new GoogleGenAITransport("")).toThrowError(/not_configured/);
  });

  it("passes the key to the SDK client", () => {
    new GoogleGenAITransport("test-key");
    expect(constructed).toEqual([{ apiKey: "test-key" }]);
  });

  it("requests JSON through interactions.create with a schema, statelessly, with SDK retries off", async () => {
    create.mockResolvedValue({ status: "completed", output_text: '{"ok":true}' });
    const signal = new AbortController().signal;
    const transport = new GoogleGenAITransport("test-key");
    const text = await transport.generateJson({ stage: "analyze", model: "gemini-flash-latest", system: "SYSTEM", input: "INPUT", schema: { type: "object" }, signal });

    expect(text).toBe('{"ok":true}');
    expect(create).toHaveBeenCalledTimes(1);
    const [params, options] = create.mock.calls[0];
    expect(params).toEqual({
      model: "gemini-flash-latest",
      input: "INPUT",
      system_instruction: "SYSTEM",
      response_format: { type: "text", mime_type: "application/json", schema: { type: "object" } },
      store: false,
    });
    expect(options.signal).toBe(signal);
    expect(options.retries).toEqual({ strategy: "none" });
  });

  it("treats an empty response as invalid output, and a failed interaction as blocked", async () => {
    const transport = new GoogleGenAITransport("test-key");
    const request = { stage: "analyze", model: "m", system: "s", input: "i", schema: {}, signal: new AbortController().signal };
    create.mockResolvedValueOnce({ status: "completed", output_text: "   " });
    await expect(transport.generateJson(request)).rejects.toMatchObject({ code: "invalid_output" });
    create.mockResolvedValueOnce({ status: "failed", output_text: undefined });
    await expect(transport.generateJson(request)).rejects.toMatchObject({ code: "blocked" });
  });

  it("propagates SDK errors untouched for classification upstream", async () => {
    const error = Object.assign(new Error("quota"), { status: 429 });
    create.mockRejectedValue(error);
    const transport = new GoogleGenAITransport("test-key");
    await expect(transport.generateJson({ stage: "x", model: "m", system: "s", input: "i", schema: {}, signal: new AbortController().signal })).rejects.toBe(error);
  });

  it("requests images with an image response format and reads output_image", async () => {
    create.mockResolvedValue({ status: "completed", output_image: { type: "image", data: "QUJD", mime_type: "image/jpeg" } });
    const transport = new GoogleGenAITransport("test-key");
    const image = await transport.generateImage({ model: "gemini-3.1-flash-lite-image", prompt: "A ramen bowl", aspectRatio: "16:9", signal: new AbortController().signal });
    expect(image).toEqual({ data: "QUJD", mimeType: "image/jpeg" });
    expect(create.mock.calls[0][0]).toEqual({
      model: "gemini-3.1-flash-lite-image",
      input: "A ramen bowl",
      response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: "16:9" },
      store: false,
    });
  });

  it("fails clearly when the image model returns no image", async () => {
    create.mockResolvedValue({ status: "completed", output_text: "I cannot draw that" });
    const transport = new GoogleGenAITransport("test-key");
    await expect(transport.generateImage({ model: "m", prompt: "p", aspectRatio: "1:1", signal: new AbortController().signal })).rejects.toMatchObject({ code: "invalid_output" });
  });
});
