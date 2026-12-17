import { z } from "zod";

/**
 * Component specification schema.
 *
 * The model never emits code. It emits a flat list of typed component specs per
 * screen; the renderer maps each validated `type` to a real React component
 * through the registry. Unknown types are kept (so nothing is silently dropped)
 * and rendered with a safe fallback.
 */

export const COMPONENT_TYPES = [
  "header",
  "navbar",
  "sidebar",
  "bottomNav",
  "hero",
  "text",
  "button",
  "buttonGroup",
  "card",
  "list",
  "productGrid",
  "form",
  "input",
  "searchBar",
  "table",
  "chart",
  "stats",
  "modal",
  "tabs",
  "image",
  "footer",
  "progress",
  "chips",
  "profile",
  "banner",
  "map",
  "divider",
  "emptyState",
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

export const ICON_NAMES = [
  "home", "search", "user", "settings", "cart", "bag", "heart", "star", "bell", "menu",
  "back", "forward", "close", "plus", "minus", "check", "filter", "map-pin", "clock", "calendar",
  "credit-card", "wallet", "truck", "package", "utensils", "coffee", "camera", "image", "mail", "phone",
  "message", "lock", "eye", "chart", "trending-up", "trending-down", "dollar", "users", "folder", "file",
  "download", "upload", "share", "edit", "trash", "bookmark", "tag", "gift", "globe", "zap",
  "shield", "help", "info", "logout", "grid", "list", "play", "music", "video", "mic",
  "sun", "moon", "activity", "target", "layers", "compass", "sparkles", "flame", "leaf", "award",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export const ACTION_VARIANTS = ["primary", "secondary", "ghost", "destructive"] as const;
export const CHART_TYPES = ["line", "bar", "area", "donut"] as const;
export const INPUT_TYPES = ["text", "email", "password", "number", "tel", "select", "textarea", "checkbox", "toggle", "date"] as const;
export const TONES = ["default", "primary", "muted", "inverse"] as const;

const short = (max: number) => z.string().trim().max(max);

/** Lenient icon: unknown names are dropped rather than failing the whole screen. */
const iconSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => ((ICON_NAMES as readonly string[]).includes(v) ? (v as IconName) : undefined))
  .optional();

const enumWithFallback = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  z
    .string()
    .trim()
    .transform((v) => ((values as readonly string[]).includes(v) ? (v as T[number]) : fallback))
    .optional();

export const actionSchema = z.object({
  label: short(60),
  variant: enumWithFallback(ACTION_VARIANTS, "secondary"),
  icon: iconSchema,
  /** Slug of the screen this action navigates to, when applicable. */
  target: short(80).optional(),
});
export type ActionSpec = z.infer<typeof actionSchema>;

export const itemSchema = z.object({
  title: short(140),
  subtitle: short(240).optional(),
  meta: short(80).optional(),
  value: short(60).optional(),
  badge: short(40).optional(),
  price: short(30).optional(),
  rating: z.number().min(0).max(5).optional(),
  icon: iconSchema,
  imagePrompt: short(400).optional(),
  active: z.boolean().optional(),
  target: short(80).optional(),
});
export type ItemSpec = z.infer<typeof itemSchema>;

export const fieldSchema = z.object({
  label: short(80),
  placeholder: short(120).optional(),
  inputType: enumWithFallback(INPUT_TYPES, "text"),
  value: short(200).optional(),
  options: z.array(short(60)).max(8).optional(),
});
export type FieldSpec = z.infer<typeof fieldSchema>;

export const seriesSchema = z.object({
  label: short(40),
  values: z.array(z.number().finite()).min(1).max(24),
});

export const componentSchema = z.object({
  id: short(60),
  /** Kept as a free string on purpose: unsupported types reach the renderer's fallback. */
  type: z.string().trim().min(1).max(40),
  variant: short(40).optional(),
  tone: enumWithFallback(TONES, "default"),
  /** Width on a 12-column grid for wide viewports. Narrow viewports stack. */
  span: z.number().int().min(1).max(12).optional(),
  title: short(160).optional(),
  subtitle: short(300).optional(),
  text: short(800).optional(),
  label: short(80).optional(),
  placeholder: short(120).optional(),
  value: short(80).optional(),
  icon: iconSchema,
  imagePrompt: short(400).optional(),
  items: z.array(itemSchema).max(16).optional(),
  actions: z.array(actionSchema).max(5).optional(),
  fields: z.array(fieldSchema).max(10).optional(),
  columns: z.array(short(40)).max(8).optional(),
  rows: z.array(z.array(short(80)).max(8)).max(12).optional(),
  chartType: enumWithFallback(CHART_TYPES, "bar"),
  series: z.array(seriesSchema).max(4).optional(),
  xLabels: z.array(short(16)).max(24).optional(),
  /** 0–100 */
  progress: z.number().min(0).max(100).optional(),
  activeIndex: z.number().int().min(0).max(15).optional(),
});
export type ComponentSpec = z.infer<typeof componentSchema>;

export function isSupportedType(type: string): type is ComponentType {
  return (COMPONENT_TYPES as readonly string[]).includes(type);
}

/** One-line guidance per component, injected into prompts so the model knows the contract. */
export const COMPONENT_GUIDE: Record<ComponentType, string> = {
  header: "Mobile app bar. title, optional subtitle, icon (leading), actions (icon buttons, max 2).",
  navbar: "Website top navigation. title (brand), items (links), actions (max 2 CTAs).",
  sidebar: "Desktop app side navigation. title (brand), items (nav entries with icon, one active).",
  bottomNav: "Mobile tab bar. items (3–5 with icon and title, exactly one active).",
  hero: "Large intro block. title, subtitle, actions, optional imagePrompt. variant: centered | split | cover.",
  text: "Copy block. title and/or text. variant: heading | body | caption | eyebrow.",
  button: "Single full-width call to action. label, variant: primary | secondary | ghost, optional icon.",
  buttonGroup: "Row of buttons. actions (2–4).",
  card: "Content card. title, subtitle, text, optional imagePrompt, actions. variant: elevated | outline | filled.",
  list: "Vertical list of rows. optional title, items (title, subtitle, meta, icon or imagePrompt, value, badge). variant: plain | cards | media.",
  productGrid: "Grid of products/tiles. optional title, items (title, subtitle, price, rating, badge, imagePrompt). variant: two | three | four | scroll.",
  form: "Form. optional title, fields, actions (submit first).",
  input: "Single input. label, placeholder, variant: text | password | email.",
  searchBar: "Search field. placeholder, optional items (filter chips).",
  table: "Data table. optional title, columns, rows (each row has one cell per column).",
  chart: "Chart. title, chartType: line | bar | area | donut, series (label + numeric values), xLabels.",
  stats: "KPI tiles. items (title = label, value, meta = delta like '+12%').",
  modal: "Dialog shown inline. title, text, actions.",
  tabs: "Segmented tabs. items (title), activeIndex.",
  image: "Standalone image. imagePrompt, optional title (caption). variant: wide | square | tall.",
  footer: "Page footer. title (brand), text, items (links).",
  progress: "Progress. title, either progress (0–100) or items (steps; mark the current one active). variant: bar | steps.",
  chips: "Chip row for categories/filters. items (title, optional icon, one active).",
  profile: "User/entity summary. title (name), subtitle, optional imagePrompt (avatar), items (title = label, value).",
  banner: "Promotional or status strip. title, text, optional icon, actions (max 1). tone drives colour.",
  map: "Map placeholder with a pin and caption. title, subtitle.",
  divider: "Thin separator. optional label.",
  emptyState: "Empty/success state. icon, title, text, actions.",
};
