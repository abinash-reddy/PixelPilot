"use client";

import { ChevronDown, Download, FileCode, FileDown, FileJson, FileText, Image as ImageIcon, Images, LoaderCircle, Maximize, Monitor, Redo2, Smartphone, Tablet, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LogoMark } from "@/components/brand/Logo";
import type { Platform } from "@/lib/schemas/design";
import type { CanvasHandle } from "./Canvas";
import { IconButton, Popover, Segmented, cx } from "./ui";
import type { Studio } from "./useStudio";

export type ExportKind = "png" | "zip" | "tokens" | "css" | "markdown" | "pdf";

const EXPORTS: { kind: ExportKind; label: string; hint: string; icon: typeof ImageIcon; needsScreen?: boolean }[] = [
  { kind: "png", label: "Selected screen", hint: "PNG · 2x", icon: ImageIcon, needsScreen: true },
  { kind: "zip", label: "All screens", hint: "ZIP of PNGs", icon: Images },
  { kind: "tokens", label: "Design tokens", hint: "JSON", icon: FileJson },
  { kind: "css", label: "CSS variables", hint: "CSS", icon: FileCode },
  { kind: "markdown", label: "Design specification", hint: "Markdown", icon: FileText },
  { kind: "pdf", label: "Project brief", hint: "PDF", icon: FileDown },
];

export function TopBar({ studio, canvas, zoom, onExport, exporting }: {
  studio: Studio;
  canvas: React.RefObject<CanvasHandle | null>;
  zoom: number;
  onExport: (kind: ExportKind) => void;
  exporting: ExportKind | null;
}) {
  const { project, saveState } = studio;
  const [name, setName] = useState(project.name);
  const [synced, setSynced] = useState(project.name);
  if (synced !== project.name) {
    setSynced(project.name);
    setName(project.name);
  }
  const hasScreens = studio.screens.some((s) => s.spec);
  const selectedReady = Boolean(studio.screens.find((s) => s.id === studio.selectedScreenId)?.spec);

  return (
    <header className="flex h-12 flex-none items-center gap-2 border-b border-line bg-panel px-3">
      <Link href="/projects" aria-label="Back to projects" title="Back to projects" className="grid h-8 w-8 flex-none place-items-center rounded-md text-fg transition-colors hover:bg-hover">
        <LogoMark size={20} />
      </Link>
      <span className="text-faint" aria-hidden>/</span>
      <input
        aria-label="Project name"
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => (name.trim() ? void studio.renameProject(name) : setName(project.name))}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setName(project.name);
            e.currentTarget.blur();
          }
        }}
        className="h-8 w-[clamp(120px,18vw,260px)] truncate rounded-md border border-transparent bg-transparent px-2 text-[13.5px] font-medium text-fg outline-none transition-colors hover:border-line focus:border-sky/70 focus:bg-ink"
      />
      <span className="hidden w-20 font-mono text-[10.5px] text-faint lg:block" aria-live="polite" data-testid="save-state">
        {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? <span className="text-bad">Save failed</span> : ""}
      </span>

      <div className="mx-auto flex items-center gap-2">
        <Segmented
          label="Fidelity"
          value={studio.mode}
          onChange={studio.setMode}
          options={[{ value: "hifi", label: "High-fidelity" }, { value: "wireframe", label: "Wireframe" }]}
        />
        <Segmented<Platform | "native">
          label="Device preview"
          value={studio.device ?? "native"}
          onChange={(value) => studio.setDevice(value === "native" ? null : value)}
          options={[
            { value: "native", label: "Auto", title: "Each screen at its designed size" },
            { value: "mobile", label: <Smartphone size={14} aria-label="Mobile 390" />, title: "Mobile · 390 px" },
            { value: "tablet", label: <Tablet size={14} aria-label="Tablet 820" />, title: "Tablet · 820 px" },
            { value: "desktop", label: <Monitor size={14} aria-label="Desktop 1440" />, title: "Desktop · 1440 px" },
          ]}
        />
      </div>

      <div className="flex items-center">
        <IconButton label={studio.undoLabel ? `Undo: ${studio.undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"} disabled={!studio.canUndo} onClick={studio.undo}><Undo2 size={15} /></IconButton>
        <IconButton label={studio.redoLabel ? `Redo: ${studio.redoLabel} (Ctrl+Shift+Z)` : "Redo (Ctrl+Shift+Z)"} disabled={!studio.canRedo} onClick={studio.redo}><Redo2 size={15} /></IconButton>
      </div>
      <span className="h-5 w-px bg-line" aria-hidden />
      <div className="flex items-center">
        <IconButton label="Zoom out" onClick={() => canvas.current?.zoomBy(1 / 1.25)}><ZoomOut size={15} /></IconButton>
        <button type="button" onClick={() => canvas.current?.zoomTo(1)} title="Zoom to 100%" className="h-8 w-12 rounded-md font-mono text-[11px] text-muted transition-colors hover:bg-hover hover:text-fg" aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset to 100%.`}>
          {Math.round(zoom * 100)}%
        </button>
        <IconButton label="Zoom in" onClick={() => canvas.current?.zoomBy(1.25)}><ZoomIn size={15} /></IconButton>
        <IconButton label="Fit all screens (Ctrl+0)" onClick={() => canvas.current?.fit()}><Maximize size={15} /></IconButton>
      </div>
      <span className="h-5 w-px bg-line" aria-hidden />

      <Popover
        label="Export"
        trigger={({ open, toggle }) => (
          <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} disabled={!hasScreens} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-fg px-3 text-[12.5px] font-medium text-ink transition-opacity hover:opacity-90 disabled:opacity-40">
            {exporting ? <LoaderCircle size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}
            Export
            <ChevronDown size={13} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <>
            {EXPORTS.map((item) => {
              const disabled = Boolean(exporting) || (item.needsScreen && !selectedReady);
              return (
                <button
                  key={item.kind}
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  onClick={() => {
                    close();
                    onExport(item.kind);
                  }}
                  className={cx("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent")}
                >
                  <item.icon size={15} className="flex-none text-muted" aria-hidden />
                  <span className="flex-1 text-[13px] text-fg">{item.label}</span>
                  <span className="font-mono text-[10.5px] text-faint">{item.hint}</span>
                </button>
              );
            })}
          </>
        )}
      </Popover>
    </header>
  );
}
