import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/lib/examples";
import { toWireSchema } from "@/lib/gemini/wire-schema";
import { COMPONENT_TYPES, ICON_NAMES, componentSchema } from "@/lib/schemas/components";
import { designTokensSchema, instructionInputSchema, promptInputSchema, requirementsSchema, screenSpecSchema, uxPlanSchema } from "@/lib/schemas/design";

describe("prompt validation", () => {
  it("accepts a real product prompt", () => {
    expect(promptInputSchema.safeParse("Create a modern food delivery application with onboarding and checkout.").success).toBe(true);
  });
  it.each([["", "empty"], ["   ", "whitespace"], ["hi", "too short"], ["1234567890123456", "no words"], ["x".repeat(2001), "too long"]])("rejects %j (%s)", (value) => {
    expect(promptInputSchema.safeParse(value).success).toBe(false);
  });
  it("trims input", () => {
    expect(promptInputSchema.parse("   A meditation app with a player   ")).toBe("A meditation app with a player");
  });
  it("validates refinement instructions", () => {
    expect(instructionInputSchema.safeParse("ok").success).toBe(false);
    expect(instructionInputSchema.safeParse("Make it darker").success).toBe(true);
    expect(instructionInputSchema.safeParse("x".repeat(1001)).success).toBe(false);
  });
});

describe("structured output validation", () => {
  it("validates every example project against the schemas", () => {
    for (const example of EXAMPLES) {
      expect(requirementsSchema.safeParse(example.requirements).success, example.id).toBe(true);
      expect(designTokensSchema.safeParse(example.tokens).success, example.id).toBe(true);
      for (const screen of example.screens) {
        const result = screenSpecSchema.safeParse(screen);
        expect(result.success, `${example.id}/${screen.slug}: ${result.success ? "" : JSON.stringify(result.error.issues[0])}`).toBe(true);
      }
    }
  });

  it("rejects structurally wrong model output", () => {
    expect(requirementsSchema.safeParse({ projectName: "X" }).success).toBe(false);
    expect(screenSpecSchema.safeParse({ slug: "a", name: "A", screenType: "x", viewport: { platform: "mobile", width: 390, height: 844 }, layout: { structure: "stack" }, components: [] }).success).toBe(false);
    expect(uxPlanSchema.safeParse({ personas: [] }).success).toBe(false);
    expect(componentSchema.safeParse({ id: "a", type: "card", items: "not-an-array" }).success).toBe(false);
    expect(componentSchema.safeParse({ id: "a", type: "chart", series: [{ label: "x", values: ["NaN"] }] }).success).toBe(false);
  });

  it("rejects colours that are not hex and normalises the ones that are", () => {
    const tokens = structuredClone(EXAMPLES[0].tokens);
    expect(designTokensSchema.safeParse({ ...tokens, colors: { ...tokens.colors, primary: "javascript:alert(1)" } }).success).toBe(false);
    expect(designTokensSchema.safeParse({ ...tokens, colors: { ...tokens.colors, primary: "red; background:url(x)" } }).success).toBe(false);
    expect(designTokensSchema.parse({ ...tokens, colors: { ...tokens.colors, primary: "#abc" } }).colors.primary).toBe("#AABBCC");
  });

  it("is lenient where a bad value can be safely repaired", () => {
    const parsed = componentSchema.parse({ id: "x", type: "card", icon: "rocket-launcher", tone: "neon", chartType: "pie", actions: [{ label: "Go", variant: "huge" }] });
    expect(parsed.icon).toBeUndefined();
    expect(parsed.tone).toBe("default");
    expect(parsed.chartType).toBe("bar");
    expect(parsed.actions?.[0].variant).toBe("secondary");
    expect(designTokensSchema.parse({ ...EXAMPLES[0].tokens, typography: { ...EXAMPLES[0].tokens.typography, headingFont: "Comic Sans MS" } }).typography.headingFont).toBe("Inter");
  });

  it("keeps unknown component types so the renderer can show a fallback", () => {
    expect(componentSchema.parse({ id: "x", type: "hologram" }).type).toBe("hologram");
  });

  it("slugifies screen slugs", () => {
    const screen = screenSpecSchema.parse({ ...EXAMPLES[0].screens[0], slug: "Order Tracking!!" });
    expect(screen.slug).toBe("order-tracking");
  });
});

describe("wire schema sent to Gemini", () => {
  const schema = toWireSchema(screenSpecSchema);
  const text = JSON.stringify(schema);

  it("is plain JSON Schema without keywords the API ignores or rejects", () => {
    for (const keyword of ["$schema", "maxLength", "minLength", "pattern", "maxItems", "additionalProperties"]) {
      expect(text.includes(`"${keyword}"`), keyword).toBe(false);
    }
    expect(schema.type).toBe("object");
  });

  it("constrains component types and icons to the registry", () => {
    const component = (schema.properties as Record<string, { items: { properties: Record<string, { enum?: string[] }> } }>).components.items.properties;
    expect(component.type.enum).toEqual([...COMPONENT_TYPES]);
    expect(component.icon.enum).toEqual([...ICON_NAMES]);
    expect(component.chartType.enum).toEqual(["line", "bar", "area", "donut"]);
  });

  it("marks only the required fields as required", () => {
    expect(schema.required).toEqual(expect.arrayContaining(["slug", "name", "components", "viewport", "layout"]));
    expect(schema.required).not.toContain("navigation");
  });

  it("produces schemas for every stage", () => {
    for (const s of [requirementsSchema, uxPlanSchema, designTokensSchema]) {
      const wire = toWireSchema(s);
      expect(wire.type).toBe("object");
      expect(Object.keys(wire.properties as object).length).toBeGreaterThan(3);
    }
    const tokens = toWireSchema(designTokensSchema) as { properties: { typography: { properties: { headingFont: { enum: string[] } } } } };
    expect(tokens.properties.typography.properties.headingFont.enum).toContain("Inter");
  });
});
