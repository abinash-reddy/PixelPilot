// @vitest-environment node
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tokensToCssVars } from "@/components/renderer/tokens";
import { EXAMPLES } from "@/lib/examples";
import { briefToPdf, fileSlug, specToMarkdown, tokensToCss, tokensToJson, type ExportSource } from "@/lib/export/documents";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";

const example = EXAMPLES[0];
const source: ExportSource = {
  name: "Saffron — Delivery",
  prompt: example.prompt,
  requirements: example.requirements,
  uxPlan: {
    personas: [{ name: "Maya", role: "Busy professional", goals: ["Order fast"], frustrations: ["Slow checkout"] }],
    journeys: [{ name: "First order", persona: "Maya", steps: [{ action: "Finds a restaurant", screen: "discover" }, { action: "Tracks the order → arrival", screen: "order-tracking" }] }],
    informationArchitecture: [{ section: "Ordering", description: "Browse | choose | pay", screens: ["discover", "menu"] }],
    navigation: { pattern: "bottom-tabs", rationale: "Thumb reach.", primaryItems: [{ label: "Discover", target: "discover" }] },
    accessibility: ["Contrast of at least 4.5:1"],
    sitemap: example.screens.map((s) => ({ slug: s.slug, name: s.name, screenType: s.screenType, purpose: `Purpose of ${s.name}`, linksTo: [], keyElements: ["list"] })),
  },
  tokens: example.tokens,
  screens: example.screens,
};

const dir = mkdtempSync(path.join(tmpdir(), "pixelpilot-export-"));

describe("design token JSON export", () => {
  it("is valid JSON in $value/$type form containing every token", () => {
    const text = tokensToJson(example.tokens);
    const file = path.join(dir, "tokens.json");
    writeFileSync(file, text);
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    expect(Object.keys(parsed.color)).toEqual(Object.keys(example.tokens.colors));
    expect(parsed.color.primary).toEqual({ $value: "#C2410C", $type: "color" });
    expect(parsed.font.family.heading.$value).toBe("Sora");
    expect(parsed.font.size.md.$value).toBe("15px");
    expect(parsed.radius.control.$value).toBe("999px");
    expect(parsed.space["4"].$value).toBe("16px");
    expect(parsed.component.card.style.$value).toBe("elevated");
  });
});

describe("CSS variables export", () => {
  it("emits exactly the variables the renderer uses", () => {
    const css = tokensToCss(example.tokens);
    writeFileSync(path.join(dir, "tokens.css"), css);
    expect(css).toMatch(/^\/\* Saffron/);
    expect(css).toContain(":root {");
    for (const [key, value] of Object.entries(tokensToCssVars(example.tokens))) expect(css).toContain(`  ${key}: ${value};`);
    expect(css.trim().endsWith("}")).toBe(true);
  });
});

describe("Markdown specification export", () => {
  const markdown = specToMarkdown(source);
  it("documents the prompt, requirements, UX plan, design system and every screen", () => {
    writeFileSync(path.join(dir, "spec.md"), markdown);
    expect(markdown).toMatch(/^# Saffron — Delivery — Design Specification/);
    for (const heading of ["## Original prompt", "## Requirements", "## UX plan", "### Personas", "### Sitemap", "### Accessibility", "## Design system", "### Colour", "## Screens"]) {
      expect(markdown, heading).toContain(heading);
    }
    for (const screen of example.screens) expect(markdown).toContain(`. ${screen.name}`);
    expect(markdown).toContain("| primary | `#C2410C` |");
    expect(markdown).toContain("| 1 | header |");
  });
  it("escapes table-breaking characters", () => {
    expect(markdown).toContain("Browse \\| choose \\| pay");
  });
  it("still works for a project that only has screens", () => {
    const minimal = specToMarkdown({ name: "X", prompt: null, requirements: null, uxPlan: null, tokens: null, screens: example.screens });
    expect(minimal).toContain("## Screens");
    expect(minimal).not.toContain("## Requirements");
  });
});

describe("PDF brief export", () => {
  it("produces a real, openable PDF", () => {
    const doc = briefToPdf(source);
    const bytes = Buffer.from(doc.output("arraybuffer"));
    const file = path.join(dir, "brief.pdf");
    writeFileSync(file, bytes);
    expect(statSync(file).size).toBeGreaterThan(3000);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.subarray(-32).toString("latin1")).toContain("%%EOF");
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const raw = bytes.toString("latin1");
    expect(raw).toContain("/Type /Page");
    expect(raw).toContain("Saffron");
  });
  it("handles a project with no plan yet", () => {
    expect(() => briefToPdf({ name: "Draft", prompt: "A thing", requirements: null, uxPlan: null, tokens: null, screens: [] })).not.toThrow();
  });
});

describe("helpers", () => {
  it("makes safe file names", () => {
    expect(fileSlug("Saffron — Delivery / v2")).toBe("saffron-delivery-v2");
    expect(fileSlug("../../etc/passwd")).toBe("etc-passwd");
    expect(fileSlug("???")).toBe("project");
  });

  it("rate limits bursts per key and recovers after the window", () => {
    resetRateLimits();
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(rateLimit("user-1", 3, 1000, t0 + i).allowed).toBe(true);
    const blocked = rateLimit("user-1", 3, 1000, t0 + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(rateLimit("user-2", 3, 1000, t0 + 10).allowed).toBe(true); // independent keys
    expect(rateLimit("user-1", 3, 1000, t0 + 1001).allowed).toBe(true);
  });
});
