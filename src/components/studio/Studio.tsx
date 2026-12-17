"use client";

import { CircleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FontLinks } from "@/components/renderer/ScreenPreview";
import { briefToPdf, fileSlug, specToMarkdown, tokensToCss, tokensToJson, type ExportSource } from "@/lib/export/documents";
import { downloadBlob, downloadText, screenNodeToPng, zipFiles } from "@/lib/export/image";
import type { ProjectBundle, ScreenVersion } from "@/lib/types";
import { Canvas, type CanvasHandle } from "./Canvas";
import { CompareDialog } from "./CompareDialog";
import { Composer } from "./Composer";
import { LeftPanel } from "./LeftPanel";
import { RightPanel } from "./RightPanel";
import { TopBar, type ExportKind } from "./TopBar";
import { cx } from "./ui";
import { useStudio } from "./useStudio";

interface Health {
  ai?: { configured: boolean; textModel: string; imageEnabled: boolean };
}

export function Studio({ initial, localMode = false }: { initial: ProjectBundle; localMode?: boolean }) {
  const studio = useStudio(initial, localMode);
  const canvas = useRef<CanvasHandle>(null);
  const [zoom, setZoom] = useState(0.5);
  const [rightTab, setRightTab] = useState<"properties" | "design" | "review">("properties");
  const [compare, setCompare] = useState<ScreenVersion | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const autoStarted = useRef(false);

  const { project, screens, designSystem, run, generate, undo, redo, selectComponent, selectedScreenId, selectedComponentId, removeComponent } = studio;

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: Health) => setHealth(body))
      .catch(() => setHealth(null));
  }, []);

  // A brand-new project starts generating as soon as the studio opens (once we know AI is configured).
  useEffect(() => {
    if (autoStarted.current || !health?.ai?.configured) return;
    if (initial.project.status === "draft" && initial.runs.length === 0) {
      autoStarted.current = true;
      generate();
    }
  }, [generate, health, initial.project.status, initial.runs.length]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === "y" && !typing) {
        event.preventDefault();
        redo();
      } else if (mod && event.key === "0") {
        event.preventDefault();
        canvas.current?.fit();
      } else if (mod && (event.key === "=" || event.key === "+")) {
        event.preventDefault();
        canvas.current?.zoomBy(1.25);
      } else if (mod && event.key === "-") {
        event.preventDefault();
        canvas.current?.zoomBy(1 / 1.25);
      } else if (event.key === "Escape" && !typing && selectedScreenId && selectedComponentId) {
        selectComponent(selectedScreenId, null);
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typing && selectedScreenId && selectedComponentId) {
        event.preventDefault();
        removeComponent(selectedScreenId, selectedComponentId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [redo, removeComponent, selectComponent, selectedComponentId, selectedScreenId, undo]);

  const exportSource = useCallback((): ExportSource => ({
    name: project.name,
    prompt: studio.prompts.find((p) => p.kind === "initial")?.content ?? null,
    requirements: project.requirements,
    uxPlan: studio.uxPlan,
    tokens: designSystem?.tokens ?? null,
    screens: screens.flatMap((s) => (s.spec ? [s.spec] : [])),
  }), [designSystem, project, screens, studio.prompts, studio.uxPlan]);

  const handleExport = useCallback(
    async (kind: ExportKind) => {
      const base = fileSlug(project.name);
      setExporting(kind);
      try {
        await studio.flushSaves();
        if (kind === "png" || kind === "zip") {
          const targets = kind === "png" ? screens.filter((s) => s.id === selectedScreenId && s.spec) : screens.filter((s) => s.spec);
          if (!targets.length) throw new Error("There is no rendered screen to export.");
          const files: { name: string; blob: Blob }[] = [];
          for (const [index, screen] of targets.entries()) {
            const node = canvas.current?.getScreenNode(screen.id);
            if (!node) throw new Error(`“${screen.name}” is not rendered on the canvas.`);
            files.push({ name: `${String(index + 1).padStart(2, "0")}-${fileSlug(screen.name)}${studio.mode === "wireframe" ? "-wireframe" : ""}.png`, blob: await screenNodeToPng(node) });
          }
          if (kind === "png") downloadBlob(files[0].blob, `${base}-${files[0].name.replace(/^\d+-/, "")}`);
          else downloadBlob(await zipFiles(files), `${base}-screens.zip`);
          studio.notify("success", kind === "png" ? "PNG exported." : `${files.length} screens exported.`);
          return;
        }
        const source = exportSource();
        if ((kind === "tokens" || kind === "css") && !source.tokens) throw new Error("There is no design system to export yet.");
        if (kind === "tokens") downloadText(tokensToJson(source.tokens!), `${base}-tokens.json`, "application/json");
        if (kind === "css") downloadText(tokensToCss(source.tokens!), `${base}-tokens.css`, "text/css");
        if (kind === "markdown") downloadText(specToMarkdown(source), `${base}-design-spec.md`, "text/markdown");
        if (kind === "pdf") downloadBlob(briefToPdf(source).output("blob"), `${base}-brief.pdf`);
        studio.notify("success", "Export downloaded.");
      } catch (error) {
        console.error(error);
        studio.notify("error", error instanceof Error ? `Export failed: ${error.message}` : "Export failed.");
      } finally {
        setExporting(null);
      }
    },
    [exportSource, project.name, screens, selectedScreenId, studio],
  );

  // Unsupported component types are reported once per project to the server log via the browser console
  // (see ScreenRenderer); nothing else to wire here.

  const generated = Boolean(project.requirements);
  const incomplete = !run?.active && (project.status === "failed" || project.status === "generating" || (project.status === "draft" && initial.runs.length > 0) || (generated && screens.some((s) => !s.spec)));
  const compareScreen = compare ? screens.find((s) => s.id === compare.screenId) : null;

  const emptyState = (
    <div className="max-w-md text-center">
      {health && !health.ai?.configured ? (
        <>
          <p className="label-mono text-warn">Configuration needed</p>
          <h2 className="mt-3 font-display text-4xl leading-none">Gemini isn’t connected.</h2>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">
            Set <code className="font-mono text-fg">GEMINI_API_KEY</code> in the server environment and restart. Your prompt is saved — generation will start from here.
          </p>
        </>
      ) : run?.active ? (
        <>
          <p className="label-mono text-flare">In flight</p>
          <h2 className="mt-3 font-display text-4xl leading-none">Planning your product…</h2>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">Screens land on the canvas as soon as the UX planner has mapped them.</p>
        </>
      ) : (
        <>
          <p className="label-mono">Empty canvas</p>
          <h2 className="mt-3 font-display text-4xl leading-none">{incomplete ? "Generation didn’t finish." : "Ready when you are."}</h2>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">{incomplete ? "Completed stages are saved. Resume to pick up where it stopped." : "Start generation to turn the prompt into screens."}</p>
          <button type="button" onClick={generate} disabled={!health?.ai?.configured} className="mt-6 h-10 rounded-lg bg-flare px-5 text-sm font-semibold text-on-flare transition-[filter] hover:brightness-110 disabled:opacity-40">
            {incomplete ? "Resume generation" : "Generate design"}
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="flex h-dvh min-w-[1024px] flex-col overflow-hidden bg-ink">
      <FontLinks tokens={[designSystem?.tokens]} />
      <TopBar studio={studio} canvas={canvas} zoom={zoom} onExport={(kind) => void handleExport(kind)} exporting={exporting} />

      {health && !health.ai?.configured && (
        <div role="alert" className="flex flex-none items-center gap-2.5 border-b border-warn/30 bg-warn/10 px-4 py-2 text-[12.5px] text-fg">
          <CircleAlert size={14} className="flex-none text-warn" aria-hidden />
          Gemini is not configured on the server, so AI generation and refinement are unavailable. Manual editing and exports still work.
        </div>
      )}
      {incomplete && screens.length > 0 && health?.ai?.configured && (
        <div role="status" className="flex flex-none items-center gap-3 border-b border-line bg-raised px-4 py-2 text-[12.5px] text-fg">
          <CircleAlert size={14} className="flex-none text-warn" aria-hidden />
          <span>Generation didn’t finish for every screen. Completed work is saved.</span>
          <button type="button" onClick={generate} className="h-7 rounded-md bg-fg px-3 text-[12px] font-medium text-ink hover:opacity-90">Resume generation</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <LeftPanel studio={studio} onFocusScreen={(id) => requestAnimationFrame(() => canvas.current?.focusScreen(id))} onCompare={setCompare} />
        <main id="main" className="relative min-w-0 flex-1">
          <Canvas
            ref={canvas}
            screens={screens}
            tokens={designSystem?.tokens ?? null}
            mode={studio.mode}
            device={studio.device}
            assets={studio.assetViews}
            selectedScreenId={selectedScreenId}
            selectedComponentId={selectedComponentId}
            busy={Boolean(run?.active)}
            onSelectScreen={studio.selectScreen}
            onSelectComponent={(screenId, componentId) => {
              selectComponent(screenId, componentId);
              if (componentId) setRightTab("properties");
            }}
            onZoomChange={setZoom}
            empty={emptyState}
          />
          <Composer studio={studio} />

          {studio.toast && (
            <div
              role={studio.toast.tone === "error" ? "alert" : "status"}
              className={cx(
                "absolute left-1/2 top-4 z-30 flex max-w-[min(520px,90%)] -translate-x-1/2 animate-fade items-center gap-3 rounded-xl border bg-raised px-4 py-2.5 text-[13px] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)]",
                studio.toast.tone === "error" ? "border-bad/40 text-fg" : studio.toast.tone === "success" ? "border-ok/30 text-fg" : "border-line text-fg",
              )}
            >
              <span className={cx("h-1.5 w-1.5 flex-none rounded-full", studio.toast.tone === "error" ? "bg-bad" : studio.toast.tone === "success" ? "bg-ok" : "bg-sky")} />
              <span className="min-w-0">{studio.toast.text}</span>
              <button type="button" onClick={studio.dismissToast} aria-label="Dismiss" className="flex-none text-faint hover:text-fg"><X size={14} aria-hidden /></button>
            </div>
          )}
        </main>
        <RightPanel studio={studio} tab={rightTab} onTab={setRightTab} />
      </div>

      {compare && compareScreen && designSystem && (
        <CompareDialog
          version={compare}
          screen={compareScreen}
          tokens={designSystem.tokens}
          assets={studio.assetViews}
          onClose={() => setCompare(null)}
          onRestore={() => {
            void studio.restoreVersion(compareScreen.id, compare.id);
            setCompare(null);
          }}
        />
      )}
    </div>
  );
}

