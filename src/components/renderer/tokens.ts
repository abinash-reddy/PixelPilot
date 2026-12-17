import type { CSSProperties } from "react";
import { isDark, mix } from "@/lib/color";
import type { DesignTokens } from "@/lib/schemas/design";

const SHADOWS: Record<DesignTokens["shadows"]["style"], [string, string]> = {
  none: ["none", "none"],
  soft: ["0 1px 2px rgba(16,24,40,.05), 0 2px 8px rgba(16,24,40,.06)", "0 4px 12px rgba(16,24,40,.07), 0 16px 32px rgba(16,24,40,.08)"],
  crisp: ["0 1px 0 rgba(16,24,40,.08), 0 1px 3px rgba(16,24,40,.12)", "0 2px 0 rgba(16,24,40,.06), 0 8px 16px rgba(16,24,40,.14)"],
  dramatic: ["0 6px 16px rgba(16,24,40,.16)", "0 18px 48px rgba(16,24,40,.28)"],
};

const DENSITY = { compact: 0.85, comfortable: 1, spacious: 1.2 } as const;

const fontStack = (family: string) =>
  `"${family}", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

/**
 * Single source of truth for how design tokens become CSS custom properties.
 * Used by the live renderer and by the CSS-variables export, so what you
 * export is exactly what you see.
 */
export function tokensToCssVars(tokens: DesignTokens): Record<string, string> {
  const { colors: c, typography: t, spacing, radii, shadows } = tokens;
  const unit = spacing.unit * DENSITY[spacing.density];
  const size = (step: number) => `${(t.baseSize * t.scale ** step).toFixed(2)}px`;
  const px = (value: number) => `${Number(value.toFixed(2))}px`;
  const [shadowSm, shadowMd] = SHADOWS[shadows.style];
  const dark = isDark(c.background);

  return {
    "--pp-primary": c.primary,
    "--pp-on-primary": c.onPrimary,
    "--pp-secondary": c.secondary,
    "--pp-on-secondary": c.onSecondary,
    "--pp-accent": c.accent,
    "--pp-bg": c.background,
    "--pp-surface": c.surface,
    "--pp-surface-alt": c.surfaceAlt,
    "--pp-text": c.text,
    "--pp-muted": c.textMuted,
    "--pp-border": c.border,
    "--pp-success": c.success,
    "--pp-warning": c.warning,
    "--pp-danger": c.danger,
    "--pp-primary-soft": mix(c.surface, c.primary, dark ? 0.22 : 0.12),
    "--pp-font-heading": fontStack(t.headingFont),
    "--pp-font-body": fontStack(t.bodyFont),
    "--pp-fs-xs": size(-2),
    "--pp-fs-sm": size(-1),
    "--pp-fs-md": size(0),
    "--pp-fs-lg": size(1),
    "--pp-fs-xl": size(2),
    "--pp-fs-2xl": size(3),
    "--pp-fs-3xl": size(4.4),
    "--pp-fw-heading": String(Math.round(t.headingWeight / 100) * 100),
    "--pp-fw-body": String(Math.round(t.bodyWeight / 100) * 100),
    "--pp-lh": String(t.lineHeight),
    "--pp-ls": `${t.letterSpacing}em`,
    "--pp-s1": px(unit),
    "--pp-s2": px(unit * 2),
    "--pp-s3": px(unit * 3),
    "--pp-s4": px(unit * 4),
    "--pp-s5": px(unit * 5),
    "--pp-s6": px(unit * 6),
    "--pp-s8": px(unit * 8),
    "--pp-s12": px(unit * 12),
    "--pp-r-sm": px(radii.sm),
    "--pp-r-md": px(radii.md),
    "--pp-r-lg": px(radii.lg),
    "--pp-r-control": radii.pill ? "999px" : px(radii.md),
    "--pp-shadow-sm": shadowSm,
    "--pp-shadow-md": shadowMd,
  };
}

export function tokensToStyle(tokens: DesignTokens): CSSProperties {
  return tokensToCssVars(tokens) as CSSProperties;
}

/** Neutral token set used for the low-fidelity wireframe view. */
export const WIREFRAME_TOKENS: DesignTokens = {
  name: "Wireframe",
  rationale: "Neutral greyscale used to review structure without visual styling.",
  colors: {
    primary: "#3D4148", onPrimary: "#FFFFFF", secondary: "#8B9099", onSecondary: "#FFFFFF", accent: "#3D4148",
    background: "#FAFAFA", surface: "#FFFFFF", surfaceAlt: "#EEEFF1", text: "#2B2E33", textMuted: "#7A7F87", border: "#C9CCD1",
    success: "#6B7078", warning: "#6B7078", danger: "#6B7078",
  },
  typography: { headingFont: "Inter", bodyFont: "Inter", baseSize: 15, scale: 1.2, headingWeight: 600, bodyWeight: 400, lineHeight: 1.45, letterSpacing: 0 },
  spacing: { unit: 4, density: "comfortable" },
  radii: { sm: 2, md: 4, lg: 6, pill: false },
  shadows: { style: "none" },
  components: { button: { style: "outline", uppercase: false }, input: { style: "outline" }, card: { style: "outline" }, navigation: { style: "surface" } },
};

const SINGLE_WEIGHT = new Set(["Instrument Serif", "DM Serif Display"]);

/** One stylesheet URL per family, so an unavailable family can never break the others. */
export function googleFontsHrefs(families: string[]): string[] {
  return [...new Set(families.filter(Boolean))].map((family) => {
    const name = encodeURIComponent(family).replace(/%20/g, "+");
    return `https://fonts.googleapis.com/css2?family=${name}${SINGLE_WEIGHT.has(family) ? "" : ":wght@400;500;600;700"}&display=swap`;
  });
}
