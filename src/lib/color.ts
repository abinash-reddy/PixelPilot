/** Small colour helpers shared by the token pipeline, the renderer and exports. */

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1–21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mix `a` toward `b` by `amount` (0–1). */
export function mix(a: string, b: string, amount: number): string {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex(ra[0] + (rb[0] - ra[0]) * amount, ra[1] + (rb[1] - ra[1]) * amount, ra[2] + (rb[2] - ra[2]) * amount);
}

export function isDark(hex: string): boolean {
  return luminance(hex) < 0.35;
}

/** Return `fg` if it is readable on `bg`, otherwise the nearest tint toward the more legible of black/white that reaches `target`. */
export function ensureContrast(fg: string, bg: string, target = 4.5): string {
  if (contrast(fg, bg) >= target) return fg.toUpperCase();
  // Pick the pole by measured contrast, not by a lightness threshold: mid-tones (e.g. orange) need black, not white.
  const pole = contrast("#FFFFFF", bg) >= contrast("#000000", bg) ? "#FFFFFF" : "#000000";
  for (let step = 1; step <= 10; step++) {
    const candidate = mix(fg, pole, step / 10);
    if (contrast(candidate, bg) >= target) return candidate;
  }
  return pole;
}
