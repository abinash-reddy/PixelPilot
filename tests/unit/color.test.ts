import { describe, expect, it } from "vitest";
import { contrast, ensureContrast, hexToRgb, mix, rgbToHex } from "@/lib/color";
import { EXAMPLES } from "@/lib/examples";
import { normalizeTokens } from "@/lib/gemini/normalize";

describe("colour utilities", () => {
  it("computes WCAG contrast", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 1);
  });
  it("round-trips hex", () => {
    expect(rgbToHex(...hexToRgb("#1A2B3C"))).toBe("#1A2B3C");
    expect(hexToRgb("#abc")).toEqual([170, 187, 204]);
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
  });
  it.each([["#E8590C", "#E8590C"], ["#FFFFFF", "#FFF8F0"], ["#222222", "#111111"], ["#8B7CFF", "#8B7CFF"], ["#FFFF00", "#FFFFFF"]])("makes %s readable on %s", (fg, bg) => {
    expect(contrast(ensureContrast(fg, bg), bg)).toBeGreaterThanOrEqual(4.5);
  });
  it("leaves readable colours untouched", () => {
    expect(ensureContrast("#1d241f", "#F4EFE6")).toBe("#1D241F");
  });
});

describe("example design systems", () => {
  it("meet AA for the pairings the renderer relies on, before and after normalisation", () => {
    for (const { id, tokens } of EXAMPLES) {
      for (const candidate of [tokens, normalizeTokens(tokens)]) {
        const c = candidate.colors;
        expect(contrast(c.text, c.background), `${id} text/background`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.text, c.surface), `${id} text/surface`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.onPrimary, c.primary), `${id} onPrimary/primary`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.onSecondary, c.secondary), `${id} onSecondary/secondary`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.textMuted, c.background), `${id} muted/background`).toBeGreaterThanOrEqual(3.5);
      }
      expect(normalizeTokens(tokens), `${id} is already normalised`).toEqual(tokens);
    }
  });
});
