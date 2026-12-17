"use client";

import { memo, useMemo, type CSSProperties, type MouseEvent } from "react";
import { isSupportedType, type ComponentSpec } from "@/lib/schemas/components";
import type { DesignTokens, ScreenSpec } from "@/lib/schemas/design";
import { REGISTRY, RenderContext, Unsupported, type AssetView, type Region } from "./components";
import { WIREFRAME_TOKENS, tokensToStyle } from "./tokens";

export interface ScreenRendererProps {
  spec: ScreenSpec;
  tokens: DesignTokens;
  mode?: "hifi" | "wireframe";
  assets?: Record<string, AssetView>;
  /** Overrides the spec's viewport width (device preview). */
  width?: number;
  minHeight?: number;
  selectedId?: string | null;
  onSelectComponent?: (componentId: string) => void;
  /** Called once per unsupported type so the host can log it. */
  onUnsupported?: (type: string, componentId: string) => void;
  className?: string;
}

const reported = new Set<string>();

function Node({ spec, selected, onSelect, onUnsupported }: {
  spec: ComponentSpec;
  selected: boolean;
  onSelect?: (id: string) => void;
  onUnsupported?: (type: string, id: string) => void;
}) {
  const entry = isSupportedType(spec.type) ? REGISTRY[spec.type] : undefined;
  if (!entry) {
    const key = `${spec.type}:${spec.id}`;
    if (!reported.has(key)) {
      reported.add(key);
      console.warn(`[pixelpilot] unsupported component type "${spec.type}" (id: ${spec.id}) — rendering fallback`);
      onUnsupported?.(spec.type, spec.id);
    }
  }
  const Component = entry?.component ?? Unsupported;
  const tone = spec.tone && spec.tone !== "default" ? spec.tone : null;
  const handleClick = onSelect
    ? (event: MouseEvent) => {
        event.stopPropagation();
        onSelect(spec.id);
      }
    : undefined;

  return (
    <div
      className={["pp-node", tone && `pp-tone-${tone}`, tone && !entry?.ownSurface && "pp-toned", selected && "is-selected"].filter(Boolean).join(" ")}
      data-node-id={spec.id}
      data-type={spec.type}
      style={spec.span ? ({ "--pp-span": spec.span } as CSSProperties) : undefined}
      onClick={handleClick}
    >
      <Component spec={spec} />
    </div>
  );
}

/**
 * Renders one validated ScreenSpec with real components. Purely declarative:
 * there is no eval, no dangerouslySetInnerHTML and no model-supplied markup.
 */
export const ScreenRenderer = memo(function ScreenRenderer({
  spec, tokens, mode = "hifi", assets, width, minHeight, selectedId, onSelectComponent, onUnsupported, className,
}: ScreenRendererProps) {
  const effective = mode === "wireframe" ? WIREFRAME_TOKENS : tokens;
  const context = useMemo(() => ({ mode, assets: assets ?? {} }), [mode, assets]);

  const regions = useMemo(() => {
    const grouped: Record<Region, ComponentSpec[]> = { top: [], side: [], bottom: [], footer: [], body: [] };
    for (const component of spec.components) {
      const region = isSupportedType(component.type) ? REGISTRY[component.type].region : "body";
      grouped[region].push(component);
    }
    return grouped;
  }, [spec.components]);

  const render = (component: ComponentSpec) => (
    <Node key={component.id} spec={component} selected={selectedId === component.id} onSelect={onSelectComponent} onUnsupported={onUnsupported} />
  );

  const style: CSSProperties = {
    ...tokensToStyle(effective),
    width: width ?? spec.viewport.width,
    minHeight: minHeight ?? spec.viewport.height,
  };

  return (
    <RenderContext.Provider value={context}>
      <div
        className={["pp-screen", className].filter(Boolean).join(" ")}
        style={style}
        data-mode={mode}
        data-structure={spec.layout.structure}
        data-platform={spec.viewport.platform}
        data-button={effective.components.button.style}
        data-button-case={effective.components.button.uppercase ? "upper" : "normal"}
        data-input={effective.components.input.style}
        data-card={effective.components.card.style}
        data-nav={effective.components.navigation.style}
        data-screen-slug={spec.slug}
      >
        {regions.side.map(render)}
        <div className="pp-main">
          {regions.top.map(render)}
          <div className="pp-body">{regions.body.map(render)}</div>
          {regions.footer.map(render)}
          {regions.bottom.map(render)}
        </div>
      </div>
    </RenderContext.Provider>
  );
});
