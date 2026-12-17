"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { AssetView } from "@/components/renderer/components";
import { ScreenPreview } from "@/components/renderer/ScreenPreview";
import type { DesignTokens } from "@/lib/schemas/design";
import type { ScreenRecord, ScreenVersion } from "@/lib/types";
import { timeAgo } from "./ui";

/** Side-by-side comparison of a stored version with the current screen, with restore. */
export function CompareDialog({ version, screen, tokens, assets, onRestore, onClose }: {
  version: ScreenVersion;
  screen: ScreenRecord;
  tokens: DesignTokens;
  assets: Record<string, AssetView>;
  onRestore: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const mobile = (screen.spec?.viewport.width ?? 390) < 600;
  const same = JSON.stringify(version.spec) === JSON.stringify(screen.spec);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      aria-labelledby="compare-title"
      className="m-auto w-[min(1180px,94vw)] max-w-none rounded-2xl border border-line bg-panel p-0 text-fg backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <div className="min-w-0">
          <h2 id="compare-title" className="text-[14px] font-medium">Compare versions · {screen.name}</h2>
          <p className="font-mono text-[10.5px] text-faint">v{version.version} · {version.label ?? version.source} · {timeAgo(version.createdAt)}</p>
        </div>
        <button type="button" onClick={onRestore} disabled={same} className="ml-auto h-8 rounded-md bg-flare px-3.5 text-[12.5px] font-semibold text-on-flare transition-[filter] hover:brightness-110 disabled:opacity-40">
          {same ? "Identical to current" : `Restore v${version.version}`}
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-hover hover:text-fg"><X size={16} aria-hidden /></button>
      </div>
      <div className="dot-grid scroll-quiet grid max-h-[76vh] grid-cols-2 gap-8 overflow-y-auto bg-ink p-8">
        {[
          { title: `Version ${version.version}`, spec: version.spec },
          { title: "Current", spec: screen.spec },
        ].map((side) => (
          <figure key={side.title} className={mobile ? "mx-auto w-full max-w-[320px]" : ""}>
            <figcaption className="label-mono mb-3">{side.title}</figcaption>
            <div className={`artboard overflow-hidden ${mobile ? "rounded-[22px]" : "rounded-lg"}`}>
              {side.spec ? <ScreenPreview spec={side.spec} tokens={tokens} assets={assets} fullHeight /> : <div className="p-10 text-center text-sm text-faint">Not available</div>}
            </div>
          </figure>
        ))}
      </div>
    </dialog>
  );
}
