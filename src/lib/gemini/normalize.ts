import { ensureContrast } from "@/lib/color";
import { isSupportedType } from "@/lib/schemas/components";
import { VIEWPORTS, slugify, type DesignTokens, type Platform, type ScreenSpec, type UxPlan } from "@/lib/schemas/design";

const SINGLETON_TYPES = new Set(["header", "navbar", "sidebar", "bottomNav", "footer"]);

/**
 * Deterministic clean-up applied after Zod validation. The model's output is
 * never trusted for identity (slug), viewport or uniqueness guarantees.
 */
export function normalizeScreen(
  spec: ScreenSpec,
  forced: { slug: string; name?: string; platform: Platform; knownSlugs?: string[] },
): { screen: ScreenSpec; unsupported: string[] } {
  const viewport = VIEWPORTS[forced.platform];
  const seenIds = new Set<string>();
  const seenSingletons = new Set<string>();
  const unsupported: string[] = [];
  const known = forced.knownSlugs ? new Set(forced.knownSlugs) : null;
  const cleanTarget = (target?: string) => {
    if (!target) return undefined;
    const slug = slugify(target);
    return !known || known.has(slug) ? slug : undefined;
  };

  const components = spec.components
    .filter((component) => {
      if (!SINGLETON_TYPES.has(component.type)) return true;
      if (seenSingletons.has(component.type)) return false;
      seenSingletons.add(component.type);
      return true;
    })
    .map((component, index) => {
      let id = slugify(component.id || `${component.type}-${index + 1}`);
      while (seenIds.has(id)) id = `${id}-${index + 1}`;
      seenIds.add(id);
      if (!isSupportedType(component.type)) unsupported.push(component.type);
      return {
        ...component,
        id,
        span: forced.platform === "mobile" ? undefined : component.span,
        items: component.items?.map((item) => ({ ...item, target: cleanTarget(item.target) })),
        actions: component.actions?.map((action) => ({ ...action, target: cleanTarget(action.target) })),
      };
    });

  const hasSidebar = components.some((c) => c.type === "sidebar");
  return {
    screen: {
      ...spec,
      slug: forced.slug,
      name: forced.name ?? spec.name,
      viewport: { platform: forced.platform, width: viewport.width, height: viewport.height },
      layout: { ...spec.layout, structure: hasSidebar ? "sidebar" : spec.layout.structure === "sidebar" ? "stack" : spec.layout.structure },
      components,
      navigation: spec.navigation
        ?.map((n) => ({ trigger: n.trigger, target: slugify(n.target) }))
        .filter((n) => !known || known.has(n.target)),
    },
    unsupported,
  };
}

/** Guarantee readable pairings regardless of what the model picked. */
export function normalizeTokens(tokens: DesignTokens): DesignTokens {
  const c = tokens.colors;
  const text = ensureContrast(ensureContrast(c.text, c.background), c.surface);
  const radii = [tokens.radii.sm, tokens.radii.md, tokens.radii.lg].sort((a, b) => a - b);
  return {
    ...tokens,
    colors: {
      ...c,
      text,
      textMuted: ensureContrast(ensureContrast(c.textMuted, c.background, 3.5), c.surface, 3.5),
      onPrimary: ensureContrast(c.onPrimary, c.primary),
      onSecondary: ensureContrast(c.onSecondary, c.secondary),
    },
    radii: { ...tokens.radii, sm: radii[0], md: radii[1], lg: radii[2] },
  };
}

/** Sitemap slugs must be unique and cross-references must resolve. */
export function normalizeUxPlan(plan: UxPlan): UxPlan {
  const seen = new Set<string>();
  const sitemap = plan.sitemap.map((node) => {
    let slug = node.slug;
    let n = 2;
    while (seen.has(slug)) slug = `${node.slug}-${n++}`;
    seen.add(slug);
    return { ...node, slug };
  });
  const known = new Set(sitemap.map((s) => s.slug));
  const resolve = (value?: string) => {
    if (!value) return undefined;
    const slug = slugify(value);
    return known.has(slug) ? slug : undefined;
  };
  return {
    ...plan,
    sitemap: sitemap.map((node) => ({
      ...node,
      parent: resolve(node.parent) === node.slug ? undefined : resolve(node.parent),
      linksTo: (node.linksTo ?? []).map(resolve).filter((s): s is string => Boolean(s) && s !== node.slug),
    })),
    navigation: {
      ...plan.navigation,
      primaryItems: plan.navigation.primaryItems.map((item) => ({ ...item, target: resolve(item.target) ?? sitemap[0].slug })),
    },
  };
}
