"use client";

import { useEffect, useRef, useState } from "react";
import type { DesignTokens, ScreenSpec } from "@/lib/schemas/design";
import type { AssetView } from "./components";
import { ScreenRenderer } from "./ScreenRenderer";
import { googleFontsHrefs } from "./tokens";

/** Loads the Google Fonts a design system needs. React hoists and de-duplicates the links. */
export function FontLinks({ tokens }: { tokens: (DesignTokens | null | undefined)[] }) {
  const families = tokens.flatMap((t) => (t ? [t.typography.headingFont, t.typography.bodyFont] : []));
  return (
    <>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      {googleFontsHrefs(["Inter", ...families]).map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="default" crossOrigin="anonymous" />
      ))}
    </>
  );
}

/**
 * A non-interactive, scaled-down rendering of a screen that fits its container
 * width. Used for thumbnails, the landing page and version comparison.
 */
export function ScreenPreview({
  spec, tokens, mode = "hifi", assets, maxHeight, className, viewportWidth, fullHeight,
}: {
  spec: ScreenSpec;
  tokens: DesignTokens;
  mode?: "hifi" | "wireframe";
  assets?: Record<string, AssetView>;
  /** Crop the preview to this many CSS pixels (after scaling). Defaults to the viewport height. */
  maxHeight?: number;
  className?: string;
  viewportWidth?: number;
  /** Show the whole screen (measured) instead of cropping to the viewport height. */
  fullHeight?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const baseWidth = viewportWidth ?? spec.viewport.width;

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = width ? width / baseWidth : 0;

  useEffect(() => {
    const element = inner.current;
    if (!fullHeight || !element) return;
    const observer = new ResizeObserver(() => setContentHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [fullHeight, scale > 0]); // eslint-disable-line react-hooks/exhaustive-deps -- re-attach once the inner node mounts

  const natural = fullHeight && contentHeight ? contentHeight : spec.viewport.height;
  const height = Math.min(maxHeight ?? Infinity, natural * scale);

  return (
    <div ref={frame} className={className} style={{ height: scale ? height : undefined, aspectRatio: scale ? undefined : `${baseWidth} / ${spec.viewport.height}`, overflow: "hidden", position: "relative" }} aria-hidden inert>
      {scale > 0 && (
        <div ref={inner} style={{ position: "absolute", top: 0, left: 0, width: baseWidth, transform: `scale(${scale})`, transformOrigin: "top left", pointerEvents: "none" }}>
          <ScreenRenderer spec={spec} tokens={tokens} mode={mode} assets={assets} width={baseWidth} />
        </div>
      )}
    </div>
  );
}
