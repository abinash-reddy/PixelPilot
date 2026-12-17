import { z } from "zod";
import { ACTION_VARIANTS, CHART_TYPES, COMPONENT_TYPES, ICON_NAMES, INPUT_TYPES, TONES } from "@/lib/schemas/components";
import { CRITIQUE_CATEGORIES, FONT_FAMILIES, PLATFORMS } from "@/lib/schemas/design";

type Json = Record<string, unknown>;

/** Enumerations the model should respect. Zod stays lenient on input and normalises; the wire schema constrains generation. */
const ENUMS: Record<string, readonly string[]> = {
  type: COMPONENT_TYPES,
  icon: ICON_NAMES,
  tone: TONES,
  chartType: CHART_TYPES,
  inputType: INPUT_TYPES,
  platform: PLATFORMS,
  structure: ["stack", "grid", "sidebar", "centered"],
  headingFont: FONT_FAMILIES,
  bodyFont: FONT_FAMILIES,
  category: CRITIQUE_CATEGORIES,
  severity: ["low", "medium", "high"],
};

/** Keywords the Gemini structured-output engine ignores or may reject; they are enforced by Zod afterwards instead. */
const STRIP = new Set([
  "$schema", "minLength", "maxLength", "pattern", "format", "default", "maxItems", "minItems",
  "minProperties", "maxProperties", "uniqueItems", "additionalProperties",
]);

function clean(node: unknown, key?: string): unknown {
  if (Array.isArray(node)) return node.map((n) => clean(n));
  if (!node || typeof node !== "object") return node;
  const source = node as Json;
  const out: Json = {};
  for (const [k, v] of Object.entries(source)) {
    if (STRIP.has(k)) continue;
    if (k === "properties" && v && typeof v === "object") {
      const props: Json = {};
      const names = Object.keys(v as Json);
      for (const [name, schema] of Object.entries(v as Json)) {
        const cleaned = clean(schema, name) as Json;
        if (cleaned.type === "string") {
          if (name === "variant" && !names.includes("id")) cleaned.enum = [...ACTION_VARIANTS];
          else if (ENUMS[name]) cleaned.enum = [...ENUMS[name]];
        }
        props[name] = cleaned;
      }
      out.properties = props;
      continue;
    }
    out[k] = clean(v);
  }
  if (key && /^(primary|onPrimary|secondary|onSecondary|accent|background|surface|surfaceAlt|text|textMuted|border|success|warning|danger)$/.test(key) && out.type === "string" && !out.enum) {
    // only colour tokens live under these names inside `colors`; harmless elsewhere
    out.description = "6-digit hex colour, e.g. #1A2B3C";
  }
  return out;
}

/** Convert a Zod schema into the JSON Schema subset sent as `response_format.schema`. */
export function toWireSchema(schema: z.ZodType): Json {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any", reused: "inline" });
  return clean(json) as Json;
}
