import { EXAMPLES, type ExampleProject } from "@/lib/examples";
import type { ComponentSpec } from "@/lib/schemas/components";
import type { Critique, DesignTokens, RefinementPlan, ScreenSpec, UxPlan } from "@/lib/schemas/design";
import type { GeminiTransport, GeneratedImage, ImageRequest, JsonRequest } from "../transport";

/**
 * TEST-ONLY transport. It stands in for the Gemini API in automated tests so
 * the pipeline, persistence and UI can be exercised deterministically and
 * without spending quota. It is never selected in production builds (see
 * `getGeminiService`), and it is not a generation engine: it replays the
 * hand-authored example projects.
 */
export interface FixtureOptions {
  /** Throw this error whenever a stage whose name starts with the key runs. Decrements `times` if given. */
  failures?: Record<string, { error: unknown; times?: number }>;
  /** Artificial latency per call, to make progress and cancellation observable. */
  delayMs?: number;
}

// 1×1 PNG
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function lineJson<T>(input: string, prefix: string): T | null {
  const line = input.split("\n").find((l) => l.startsWith(prefix));
  if (!line) return null;
  try {
    return JSON.parse(line.slice(prefix.length).trim()) as T;
  } catch {
    return null;
  }
}

function tagged(input: string, tag: string): string {
  const match = input.match(new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`));
  return match?.[1] ?? "";
}

function pickExample(input: string): ExampleProject {
  const byName = EXAMPLES.find((example) => input.includes(example.requirements.projectName));
  if (byName) return byName;
  const text = input.toLowerCase();
  if (/(saas|analytics|dashboard|metrics|subscription)/.test(text)) return EXAMPLES[2];
  if (/(e-?commerce|store|shop|furniture|product listing|website)/.test(text)) return EXAMPLES[1];
  return EXAMPLES[0];
}

function toUxPlan(example: ExampleProject): UxPlan {
  const slugs = example.screens.map((s) => s.slug);
  return {
    personas: [{ name: "Maya", role: example.requirements.targetAudience[0], goals: example.requirements.userGoals.slice(0, 2), frustrations: ["Too many steps to finish a simple task"] }],
    journeys: [{ name: "First successful session", persona: "Maya", steps: example.screens.map((s) => ({ action: `Uses ${s.name}`, screen: s.slug })).concat([{ action: "Returns later", screen: slugs[0] }]) }],
    informationArchitecture: [{ section: "Core", description: "The main flow of the product.", screens: slugs }],
    navigation: {
      pattern: example.requirements.platform === "mobile" ? "bottom-tabs" : example.screens[0].layout.structure === "sidebar" ? "sidebar" : "top-nav",
      rationale: "Keeps the primary destinations one tap away.",
      primaryItems: example.screens.slice(0, 3).map((s) => ({ label: s.name, target: s.slug })),
    },
    accessibility: ["Keep body text at 4.5:1 contrast or better.", "Touch targets are at least 44 px."],
    sitemap: example.screens.map((s, index) => ({
      slug: s.slug, name: s.name, screenType: s.screenType, purpose: example.requirements.requiredScreens[index]?.purpose ?? `Shows ${s.name}.`,
      linksTo: slugs.filter((slug) => slug !== s.slug).slice(0, 2), keyElements: s.components.slice(0, 4).map((c) => c.type),
    })),
  };
}

/** Wireframes carry structure and labels, but no imagery, tone or variants. */
function toWireframe(screen: ScreenSpec): ScreenSpec {
  return {
    ...screen,
    components: screen.components.map((component) => {
      const rest = { ...component };
      delete rest.imagePrompt;
      delete rest.tone;
      delete rest.variant;
      if (rest.items) {
        rest.items = rest.items.map((item) => {
          const cleanItem = { ...item };
          delete cleanItem.imagePrompt;
          return cleanItem;
        });
      }
      return rest as ComponentSpec;
    }),
  };
}

function genericScreen(slug: string, name: string, platform: ScreenSpec["viewport"]["platform"]): ScreenSpec {
  return {
    slug, name, screenType: "generic",
    viewport: { platform, width: platform === "mobile" ? 390 : 1440, height: platform === "mobile" ? 844 : 900 },
    layout: { structure: "stack" },
    components: [
      { id: "top", type: platform === "mobile" ? "header" : "navbar", title: name, icon: "back" },
      { id: "intro", type: "text", variant: "heading", title: name, text: `Everything related to ${name.toLowerCase()} in one place.` },
      { id: "items", type: "list", variant: "cards", items: [{ title: "First item", subtitle: "Recently added", icon: "star" }, { title: "Second item", subtitle: "Saved last week", icon: "bookmark" }] },
      { id: "cta", type: "button", label: "Continue", variant: "primary" },
    ] as ComponentSpec[],
  };
}

export class FixtureTransport implements GeminiTransport {
  readonly calls: { stage: string; input: string; system: string; schema: Record<string, unknown> }[] = [];
  readonly imageCalls: ImageRequest[] = [];

  constructor(private readonly options: FixtureOptions = {}) {}

  private async gate(stage: string, signal: AbortSignal) {
    if (this.options.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, this.options.delayMs);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        }, { once: true });
      });
    }
    if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    const key = Object.keys(this.options.failures ?? {}).find((k) => stage.startsWith(k));
    if (key) {
      const failure = this.options.failures![key];
      if (failure.times === undefined || failure.times > 0) {
        if (failure.times !== undefined) failure.times -= 1;
        throw failure.error;
      }
    }
  }

  async generateJson(request: JsonRequest): Promise<string> {
    this.calls.push({ stage: request.stage, input: request.input, system: request.system, schema: request.schema });
    await this.gate(request.stage, request.signal);
    const { stage, input } = request;
    const example = pickExample(stage === "analyze" ? tagged(input, "user_request") : input);
    const slug = input.match(/^SCREEN_SLUG: (.+)$/m)?.[1]?.trim() ?? "";

    if (stage === "analyze") return JSON.stringify(example.requirements);
    if (stage === "ux-plan") return JSON.stringify(toUxPlan(example));
    if (stage === "design-system") return JSON.stringify(example.tokens);

    if (stage.startsWith("wireframe:")) {
      const screen = example.screens.find((s) => s.slug === slug);
      const name = lineJson<{ name?: string }>(input, "Screen to wireframe:")?.name ?? slug;
      return JSON.stringify(toWireframe(screen ?? genericScreen(slug, name, example.requirements.platform)));
    }
    if (stage.startsWith("hifi:")) {
      const screen = example.screens.find((s) => s.slug === slug);
      if (screen) return JSON.stringify(screen);
      const wireframe = lineJson<ScreenSpec>(input, "Wireframe to convert:") ?? genericScreen(slug, slug, example.requirements.platform);
      return JSON.stringify({
        ...wireframe,
        components: [...wireframe.components, { id: "promo", type: "banner", tone: "primary", icon: "sparkles", title: "Fresh from the studio", text: "High-fidelity pass applied." }],
      });
    }
    if (stage === "critique") {
      const critique: Critique = {
        score: 86,
        summary: "A coherent set with a clear primary flow. Navigation is consistent and the palette holds together across screens.",
        strengths: ["Consistent navigation across screens", "Clear primary action on each screen"],
        issues: [{ screen: lineJson<{ slug: string }[]>(input, "Screens:")?.[0]?.slug ?? example.screens[0].slug, category: "accessibility", severity: "medium", problem: "The promotional banner relies on colour alone to stand out.", suggestion: "Add an icon and a clear text label to the promotional banner." }],
      };
      return JSON.stringify(critique);
    }
    if (stage === "refine-plan") {
      const instruction = tagged(input, "instruction");
      const focus = input.match(/^Screen in focus: (.+)$/m)?.[1]?.trim();
      const screens = lineJson<{ slug: string }[]>(input, "Existing screens:") ?? [];
      const plan: RefinementPlan = { summary: `Applying: ${instruction}`, screenEdits: [], newScreens: [], removeScreens: [] };
      const addMatch = instruction.match(/add (?:a |an )?(?:new )?(.+?) screen/i);
      if (/\b(colou?r|palette|font|typeface|dark|light theme|radius|corner|spacing|shadow)\b/i.test(instruction)) plan.designSystemInstruction = instruction;
      else if (addMatch) plan.newScreens.push({ name: addMatch[1].replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40), purpose: instruction });
      else plan.screenEdits.push({ slug: focus ?? screens[0]?.slug ?? "", instruction });
      return JSON.stringify(plan);
    }
    if (stage.startsWith("refine:")) {
      const current = lineJson<ScreenSpec>(input, "Current screen:");
      const instruction = tagged(input, "instruction");
      if (!current) return JSON.stringify(genericScreen(slug, slug, example.requirements.platform));
      const note: ComponentSpec = { id: `refined-${current.components.length + 1}`, type: "banner", tone: "primary", icon: "sparkles", title: instruction.slice(0, 120), text: "Added by refinement" } as ComponentSpec;
      const firstBody = current.components.findIndex((c) => !["header", "navbar", "sidebar"].includes(c.type));
      const components = [...current.components];
      components.splice(Math.max(0, firstBody), 0, note);
      return JSON.stringify({ ...current, components });
    }
    if (stage === "refine-tokens") {
      const tokens = lineJson<DesignTokens>(input, "Current tokens:") ?? example.tokens;
      const hex = tagged(input, "instruction").match(/#[0-9a-fA-F]{6}/)?.[0] ?? "#0F766E";
      return JSON.stringify({ ...tokens, colors: { ...tokens.colors, primary: hex.toUpperCase(), onPrimary: "#FFFFFF" }, rationale: "Primary colour updated on request." });
    }
    throw new Error(`FixtureTransport: no fixture for stage "${stage}"`);
  }

  async generateImage(request: ImageRequest): Promise<GeneratedImage> {
    this.imageCalls.push(request);
    await this.gate("image", request.signal);
    return { data: PIXEL, mimeType: "image/png" };
  }
}
