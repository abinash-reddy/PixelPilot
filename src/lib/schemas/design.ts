import { z } from "zod";
import { componentSchema } from "./components";

const short = (max: number) => z.string().trim().max(max);
const nonEmpty = (max: number) => z.string().trim().min(1).max(max);

export const PLATFORMS = ["mobile", "tablet", "desktop"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const VIEWPORTS: Record<Platform, { width: number; height: number; label: string }> = {
  mobile: { width: 390, height: 844, label: "Mobile" },
  tablet: { width: 820, height: 1180, label: "Tablet" },
  desktop: { width: 1440, height: 900, label: "Desktop" },
};

const platformSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => ((PLATFORMS as readonly string[]).includes(v) ? (v as Platform) : v.includes("web") || v.includes("desk") ? "desktop" : "mobile"));

export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "screen"
  );
}

// ── Stage 1: requirements ────────────────────────────────────────────────────
export const requirementsSchema = z.object({
  projectName: nonEmpty(80),
  appType: nonEmpty(80),
  summary: nonEmpty(600),
  platform: platformSchema,
  targetAudience: z.array(nonEmpty(160)).min(1).max(6),
  userGoals: z.array(nonEmpty(200)).min(1).max(8),
  features: z.array(nonEmpty(200)).min(1).max(16),
  requiredScreens: z
    .array(z.object({ name: nonEmpty(60), purpose: nonEmpty(240) }))
    .min(1)
    .max(12),
  designPreferences: z.object({
    mood: nonEmpty(200),
    colorDirection: short(200).optional(),
    typographyDirection: short(200).optional(),
    references: z.array(short(120)).max(5).optional(),
  }),
});
export type Requirements = z.infer<typeof requirementsSchema>;

// ── Stage 2: UX plan ─────────────────────────────────────────────────────────
export const sitemapNodeSchema = z.object({
  slug: nonEmpty(60).transform(slugify),
  name: nonEmpty(60),
  screenType: nonEmpty(40),
  purpose: nonEmpty(300),
  /** Slug of the parent screen, or empty for a root screen. */
  parent: short(60).optional(),
  /** Slugs this screen links to. */
  linksTo: z.array(short(60)).max(10).optional(),
  keyElements: z.array(nonEmpty(120)).min(1).max(10),
});
export type SitemapNode = z.infer<typeof sitemapNodeSchema>;

export const uxPlanSchema = z.object({
  personas: z
    .array(
      z.object({
        name: nonEmpty(60),
        role: nonEmpty(120),
        goals: z.array(nonEmpty(200)).min(1).max(5),
        frustrations: z.array(nonEmpty(200)).max(5),
      }),
    )
    .min(1)
    .max(4),
  journeys: z
    .array(
      z.object({
        name: nonEmpty(100),
        persona: nonEmpty(60),
        steps: z.array(z.object({ action: nonEmpty(200), screen: short(60) })).min(2).max(10),
      }),
    )
    .min(1)
    .max(4),
  informationArchitecture: z
    .array(z.object({ section: nonEmpty(80), description: nonEmpty(300), screens: z.array(short(60)).max(12) }))
    .min(1)
    .max(8),
  navigation: z.object({
    pattern: nonEmpty(60),
    rationale: nonEmpty(400),
    primaryItems: z.array(z.object({ label: nonEmpty(30), icon: short(30).optional(), target: short(60) })).max(7),
  }),
  accessibility: z.array(nonEmpty(300)).min(1).max(8),
  sitemap: z.array(sitemapNodeSchema).min(1).max(12),
});
export type UxPlan = z.infer<typeof uxPlanSchema>;

// ── Stage 3: design system ───────────────────────────────────────────────────
const hex = z
  .string()
  .trim()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "must be a hex colour like #1A2B3C")
  .transform((v) => (v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v).toUpperCase());

export const FONT_FAMILIES = [
  "Inter", "Manrope", "DM Sans", "Plus Jakarta Sans", "Space Grotesk", "Sora", "Outfit", "Poppins",
  "Figtree", "Work Sans", "IBM Plex Sans", "Nunito", "Rubik", "Lexend", "Urbanist",
  "Playfair Display", "Fraunces", "DM Serif Display", "Lora", "Instrument Serif", "Bricolage Grotesque",
] as const;

const fontSchema = z
  .string()
  .trim()
  .transform((v) => FONT_FAMILIES.find((f) => f.toLowerCase() === v.toLowerCase()) ?? "Inter");

export const designTokensSchema = z.object({
  name: nonEmpty(60),
  rationale: nonEmpty(500),
  colors: z.object({
    primary: hex,
    onPrimary: hex,
    secondary: hex,
    onSecondary: hex,
    accent: hex,
    background: hex,
    surface: hex,
    surfaceAlt: hex,
    text: hex,
    textMuted: hex,
    border: hex,
    success: hex,
    warning: hex,
    danger: hex,
  }),
  typography: z.object({
    headingFont: fontSchema,
    bodyFont: fontSchema,
    /** Base body size in px. */
    baseSize: z.number().min(12).max(20),
    /** Modular scale ratio, e.g. 1.2 */
    scale: z.number().min(1.05).max(1.6),
    headingWeight: z.number().min(400).max(900),
    bodyWeight: z.number().min(300).max(600),
    lineHeight: z.number().min(1.1).max(2),
    letterSpacing: z.number().min(-0.05).max(0.1),
  }),
  /** Base spacing unit in px; the scale is derived from it. */
  spacing: z.object({ unit: z.number().min(2).max(12), density: z.enum(["compact", "comfortable", "spacious"]) }),
  radii: z.object({
    sm: z.number().min(0).max(32),
    md: z.number().min(0).max(40),
    lg: z.number().min(0).max(56),
    pill: z.boolean(),
  }),
  shadows: z.object({ style: z.enum(["none", "soft", "crisp", "dramatic"]) }),
  components: z.object({
    button: z.object({ style: z.enum(["solid", "soft", "outline"]), uppercase: z.boolean() }),
    input: z.object({ style: z.enum(["outline", "filled", "underline"]) }),
    card: z.object({ style: z.enum(["elevated", "outline", "filled"]) }),
    navigation: z.object({ style: z.enum(["solid", "surface", "floating"]) }),
  }),
});
export type DesignTokens = z.infer<typeof designTokensSchema>;

// ── Stage 4/5: screens ───────────────────────────────────────────────────────
export const screenSpecSchema = z.object({
  slug: nonEmpty(60).transform(slugify),
  name: nonEmpty(60),
  screenType: nonEmpty(40),
  purpose: short(300).optional(),
  // The viewport is always overwritten from the project's platform, so odd values must not fail a whole screen.
  viewport: z.object({
    platform: platformSchema,
    width: z.number().transform((v) => Math.round(Math.min(2560, Math.max(280, v)))),
    height: z.number().transform((v) => Math.round(Math.min(4000, Math.max(400, v)))),
  }),
  layout: z.object({
    /** How the body is arranged. */
    structure: z
      .string()
      .trim()
      .transform((v) => (["stack", "grid", "sidebar", "centered"].includes(v) ? (v as "stack" | "grid" | "sidebar" | "centered") : "stack")),
    scrolls: z.boolean().optional(),
    notes: short(300).optional(),
  }),
  /** Ordered top to bottom. header/navbar/sidebar/bottomNav/footer are placed in their regions by the renderer. */
  components: z.array(componentSchema).min(1).max(24),
  navigation: z
    .array(z.object({ trigger: nonEmpty(100), target: nonEmpty(60) }))
    .max(12)
    .optional(),
});
export type ScreenSpec = z.infer<typeof screenSpecSchema>;

// ── Stage 6: critique ────────────────────────────────────────────────────────
export const CRITIQUE_CATEGORIES = [
  "consistency", "missing-component", "layout", "readability", "accessibility", "navigation", "responsiveness",
] as const;

export const critiqueSchema = z.object({
  score: z.number().min(0).max(100),
  summary: nonEmpty(600),
  strengths: z.array(nonEmpty(240)).max(6),
  issues: z
    .array(
      z.object({
        screen: short(60),
        category: z
          .string()
          .trim()
          .transform((v) => ((CRITIQUE_CATEGORIES as readonly string[]).includes(v) ? v : "layout")),
        severity: z
          .string()
          .trim()
          .toLowerCase()
          .transform((v) => (["low", "medium", "high"].includes(v) ? (v as "low" | "medium" | "high") : "medium")),
        problem: nonEmpty(300),
        suggestion: nonEmpty(300),
      }),
    )
    .max(16),
});
export type Critique = z.infer<typeof critiqueSchema>;

// ── Stage 7: refinement plan ─────────────────────────────────────────────────
export const refinementPlanSchema = z.object({
  summary: nonEmpty(400),
  /** Present only when the instruction changes colours, type, spacing, radii or component styles. */
  designSystemInstruction: short(600).optional(),
  screenEdits: z.array(z.object({ slug: nonEmpty(60), instruction: nonEmpty(600) })).max(12),
  newScreens: z.array(z.object({ name: nonEmpty(60), purpose: nonEmpty(300) })).max(4),
  removeScreens: z.array(nonEmpty(60)).max(6),
});
export type RefinementPlan = z.infer<typeof refinementPlanSchema>;

// ── Request validation ───────────────────────────────────────────────────────
export const promptInputSchema = z
  .string()
  .trim()
  .min(12, "Describe the product in a little more detail (at least 12 characters).")
  .max(2000, "Keep the prompt under 2,000 characters.")
  .refine((v) => /[a-zA-Z]{3,}/.test(v), "The prompt needs to contain words.");

export const instructionInputSchema = z
  .string()
  .trim()
  .min(3, "Tell the assistant what to change.")
  .max(1000, "Keep the instruction under 1,000 characters.");
