"use client";

import { LoaderCircle } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { AssetView } from "@/components/renderer/components";
import { ScreenRenderer } from "@/components/renderer/ScreenRenderer";
import { VIEWPORTS, type DesignTokens, type Platform } from "@/lib/schemas/design";
import type { ScreenRecord } from "@/lib/types";

export interface CanvasHandle {
  zoomBy: (factor: number) => void;
  zoomTo: (zoom: number) => void;
  fit: () => void;
  focusScreen: (screenId: string) => void;
  /** The rendered `.pp-screen` element for a screen (used for PNG export). */
  getScreenNode: (screenId: string) => HTMLElement | null;
}

interface CanvasProps {
  screens: ScreenRecord[];
  tokens: DesignTokens | null;
  mode: "hifi" | "wireframe";
  device: Platform | null;
  assets: Record<string, AssetView>;
  selectedScreenId: string | null;
  selectedComponentId: string | null;
  busy: boolean;
  onSelectScreen: (screenId: string | null) => void;
  onSelectComponent: (screenId: string, componentId: string | null) => void;
  onZoomChange: (zoom: number) => void;
  empty: React.ReactNode;
}

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 2.5;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(
  { screens, tokens, mode, device, assets, selectedScreenId, selectedComponentId, busy, onSelectScreen, onSelectComponent, onZoomChange, empty },
  ref,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 60, y: 90, z: 0.5 });
  const viewRef = useRef(view);
  const [panning, setPanning] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null>(null);
  const didFit = useRef(false);

  const apply = useCallback(
    (next: { x: number; y: number; z: number }) => {
      viewRef.current = next;
      setView(next);
      onZoomChange(next.z);
    },
    [onZoomChange],
  );

  const zoomAround = useCallback(
    (zoom: number, cx?: number, cy?: number) => {
      const element = viewport.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const px = cx ?? rect.width / 2;
      const py = cy ?? rect.height / 2;
      const current = viewRef.current;
      const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
      const ratio = z / current.z;
      apply({ z, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio });
    },
    [apply],
  );

  const fit = useCallback(() => {
    const element = viewport.current;
    const content = world.current;
    if (!element || !content || !content.offsetWidth) return;
    const padX = 72;
    const padTop = 96;
    const padBottom = 170; // leave room for the composer
    const z = clamp(Math.min((element.clientWidth - padX * 2) / content.offsetWidth, (element.clientHeight - padTop - padBottom) / content.offsetHeight), MIN_ZOOM, 1);
    apply({ z, x: Math.max(padX, (element.clientWidth - content.offsetWidth * z) / 2), y: padTop });
  }, [apply]);

  const focusScreen = useCallback(
    (screenId: string) => {
      const element = viewport.current;
      const artboard = world.current?.querySelector<HTMLElement>(`[data-artboard="${screenId}"]`);
      if (!element || !artboard) return;
      const current = viewRef.current;
      const z = Math.max(current.z, 0.35);
      const centerX = artboard.offsetLeft + artboard.offsetWidth / 2;
      apply({ z, x: element.clientWidth / 2 - centerX * z, y: Math.min(96, element.clientHeight / 2 - (artboard.offsetTop + Math.min(artboard.offsetHeight, 900) / 2) * z) });
    },
    [apply],
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: (factor) => zoomAround(viewRef.current.z * factor),
      zoomTo: (zoom) => zoomAround(zoom),
      fit,
      focusScreen,
      getScreenNode: (screenId) => world.current?.querySelector<HTMLElement>(`[data-artboard="${screenId}"] .pp-screen`) ?? null,
    }),
    [fit, focusScreen, zoomAround],
  );

  // Fit once when the first screens arrive, and again when the device preview changes artboard sizes.
  useLayoutEffect(() => {
    if (!screens.length) {
      didFit.current = false;
      return;
    }
    if (!didFit.current) {
      didFit.current = true;
      requestAnimationFrame(fit);
    }
  }, [screens.length, fit]);
  useEffect(() => {
    if (didFit.current) requestAnimationFrame(fit);
  }, [device, fit]);

  // Wheel: pinch / ctrl+wheel zooms around the pointer, plain wheel pans. Needs a non-passive listener.
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        zoomAround(viewRef.current.z * Math.exp(-event.deltaY * 0.0035), event.clientX - rect.left, event.clientY - rect.top);
      } else {
        const current = viewRef.current;
        apply({ ...current, x: current.x - (event.shiftKey ? event.deltaY : event.deltaX), y: current.y - (event.shiftKey ? 0 : event.deltaY) });
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [apply, zoomAround]);

  useEffect(() => {
    const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space" && !typing(event.target)) {
        event.preventDefault();
        setSpaceHeld(true);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpaceHeld(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const onPointerDown = (event: React.PointerEvent) => {
    const onBackground = !(event.target as HTMLElement).closest("[data-artboard]");
    if (!(onBackground || spaceHeld || event.button === 1) || event.button === 2) return;
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: viewRef.current.x, y: viewRef.current.y, moved: false };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setPanning(true);
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) state.moved = true;
    apply({ ...viewRef.current, x: state.x + dx, y: state.y + dy });
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    drag.current = null;
    setPanning(false);
    if (!state.moved && !(event.target as HTMLElement).closest("[data-artboard]")) onSelectScreen(null);
  };

  const size = device ? VIEWPORTS[device] : null;

  return (
    <div
      ref={viewport}
      className={`dot-grid relative h-full w-full touch-none select-none overflow-hidden bg-ink ${panning ? "cursor-grabbing" : spaceHeld ? "cursor-grab" : "cursor-default"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="application"
      aria-label="Design canvas. Scroll to pan, hold Ctrl and scroll to zoom."
      data-testid="canvas"
    >
      {screens.length === 0 ? (
        <div className="absolute inset-0 grid place-items-center p-8">{empty}</div>
      ) : (
        <div ref={world} className="absolute left-0 top-0 flex w-max origin-top-left items-start gap-28 will-change-transform" style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.z})` }}>
          {screens.map((screen, index) => {
            const spec = mode === "wireframe" ? (screen.wireframeSpec ?? screen.spec) : (screen.spec ?? screen.wireframeSpec);
            const renderMode = mode === "wireframe" || !screen.spec ? "wireframe" : "hifi";
            const selected = screen.id === selectedScreenId;
            const width = size?.width ?? spec?.viewport.width ?? 390;
            const height = size?.height ?? spec?.viewport.height ?? 844;
            const mobile = width < 600;
            // Labels stay readable at any zoom by counter-scaling.
            const labelScale = 1 / view.z;
            return (
              <section key={screen.id} data-artboard={screen.id} className="relative flex-none" style={{ width }} aria-label={`Screen ${index + 1}: ${screen.name}`}>
                <button
                  type="button"
                  onClick={() => onSelectScreen(screen.id)}
                  className={`absolute bottom-full left-0 mb-2 flex origin-bottom-left items-center gap-2 overflow-hidden whitespace-nowrap font-mono text-[11px] tracking-[0.04em] ${selected ? "text-sky" : "text-faint hover:text-muted"}`}
                  style={{ transform: `scale(${labelScale})`, maxWidth: width * view.z }}
                  data-export-ignore="true"
                >
                  <span className="flex-none">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 truncate font-sans text-[12.5px] tracking-normal">{screen.name}</span>
                  <span className="flex-none text-faint">{width}×{height}</span>
                  {!screen.spec && screen.wireframeSpec && <span className="flex-none rounded bg-raised px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.1em] text-muted">Wireframe</span>}
                </button>
                <div
                  className={`artboard overflow-hidden ${selected ? "is-selected" : ""} ${mobile ? "rounded-[28px]" : "rounded-lg"}`}
                  onClick={() => {
                    if (!spaceHeld) onSelectComponent(screen.id, null);
                  }}
                >
                  {spec && tokens ? (
                    <ScreenRenderer
                      spec={spec}
                      tokens={tokens}
                      mode={renderMode}
                      assets={assets}
                      width={width}
                      minHeight={height}
                      selectedId={selected ? selectedComponentId : null}
                      onSelectComponent={spaceHeld ? undefined : (componentId) => onSelectComponent(screen.id, componentId)}
                    />
                  ) : (
                    <div className="grid place-items-center bg-[#15171c]" style={{ width, height }}>
                      <div className="flex flex-col items-center gap-4 text-center" style={{ transform: `scale(${Math.min(3, labelScale)})` }}>
                        {busy ? <LoaderCircle size={20} className="animate-spin text-flare" aria-hidden /> : <span className="h-2 w-2 rounded-full bg-faint" />}
                        <div>
                          <div className="text-[13px] text-fg">{screen.name}</div>
                          <div className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">{busy ? "In the queue" : "Not generated"}</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
});
