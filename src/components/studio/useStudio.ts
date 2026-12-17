"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AssetView } from "@/components/renderer/components";
import { ClientApiError, api, streamEvents } from "@/lib/client-api";
import { hashPrompt } from "@/lib/hash";
import { saveLocalProjectBundle } from "@/lib/local-store";
import type { ComponentSpec } from "@/lib/schemas/components";
import type { DesignTokens, Platform, ScreenSpec } from "@/lib/schemas/design";
import type { AssetRecord, DesignSystemRecord, PipelineEvent, ProjectBundle, ScreenRecord, ScreenVersion } from "@/lib/types";

export interface StageView {
  stage: string;
  label: string;
  status: "running" | "done" | "failed" | "skipped";
  detail?: string;
  done?: number;
  total?: number;
}

export interface RunView {
  kind: "generate" | "refine" | "regenerate" | "add_screen" | "critique";
  title: string;
  active: boolean;
  stages: StageView[];
  summary?: string;
  error?: { stage: string; message: string; retryable: boolean; code: string };
  /** Re-runs the same operation. */
  retry?: () => void;
}

type Change =
  | { kind: "screen"; screenId: string; before: ScreenSpec; after: ScreenSpec }
  | { kind: "tokens"; before: DesignTokens; after: DesignTokens };

interface HistoryEntry {
  label: string;
  key?: string;
  at: number;
  changes: Change[];
}

export interface ImageSlot {
  prompt: string;
  aspectRatio: "1:1" | "4:3" | "3:4" | "16:9";
  componentId: string;
}

/** Every image a screen needs, with the aspect ratio its slot is rendered at. Mirrors the renderer's fallbacks. */
export function collectImages(spec: ScreenSpec | null | undefined): ImageSlot[] {
  if (!spec) return [];
  const slots: ImageSlot[] = [];
  const seen = new Set<string>();
  const add = (prompt: string | undefined, aspectRatio: ImageSlot["aspectRatio"], componentId: string) => {
    if (!prompt?.trim()) return;
    const key = hashPrompt(prompt);
    if (seen.has(key)) return;
    seen.add(key);
    slots.push({ prompt, aspectRatio, componentId });
  };
  for (const c of spec.components) {
    switch (c.type) {
      case "hero":
        add(c.imagePrompt, c.variant === "split" ? "4:3" : "16:9", c.id);
        break;
      case "card":
        add(c.imagePrompt, "16:9", c.id);
        break;
      case "list":
        c.items?.forEach((item) => add(item.imagePrompt, "1:1", c.id));
        break;
      case "productGrid":
        c.items?.forEach((item) => add(item.imagePrompt ?? item.title, "1:1", c.id));
        break;
      case "image":
        add(c.imagePrompt ?? c.title ?? "Image", c.variant === "square" ? "1:1" : c.variant === "tall" ? "3:4" : "16:9", c.id);
        break;
      case "profile":
        add(c.imagePrompt ?? `Portrait of ${c.title ?? "user"}`, "1:1", c.id);
        break;
      case "emptyState":
        add(c.imagePrompt, "4:3", c.id);
        break;
    }
  }
  return slots;
}

const message = (error: unknown, fallback: string) => (error instanceof ClientApiError ? error.message : fallback);

export function useStudio(initial: ProjectBundle, localMode = false) {
  const projectId = initial.project.id;
  const [project, setProject] = useState(initial.project);
  const [prompts, setPrompts] = useState(initial.prompts);
  const [uxPlan, setUxPlan] = useState(initial.uxPlan);
  const [designSystem, setDesignSystem] = useState<DesignSystemRecord | null>(initial.designSystem);
  const [screens, setScreens] = useState<ScreenRecord[]>(initial.screens);
  const [assets, setAssets] = useState<AssetRecord[]>(initial.assets);
  const [runs, setRuns] = useState(initial.runs);

  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(initial.screens[0]?.id ?? null);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [mode, setMode] = useState<"hifi" | "wireframe">("hifi");
  const [device, setDevice] = useState<Platform | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [toast, setToast] = useState<{ tone: "info" | "error" | "success"; text: string } | null>(null);
  const [loadingImages, setLoadingImages] = useState<Set<string>>(new Set());
  const [versions, setVersions] = useState<ScreenVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [history, setHistory] = useState<{ past: HistoryEntry[]; future: HistoryEntry[] }>({ past: [], future: [] });

  // Latest values for callbacks that must not be re-created on every keystroke.
  const screensRef = useRef(screens);
  const tokensRef = useRef(designSystem?.tokens ?? null);
  const bundleRef = useRef<ProjectBundle>(initial);
  useEffect(() => {
    screensRef.current = screens;
    tokensRef.current = designSystem?.tokens ?? null;
    const latest: ProjectBundle = { project, prompts, uxPlan, designSystem, screens, assets, runs };
    bundleRef.current = latest;
    if (localMode) saveLocalProjectBundle(latest);
  }, [assets, designSystem, localMode, project, prompts, runs, screens, uxPlan]);

  const abortRef = useRef<AbortController | null>(null);
  const pendingScreens = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingTokens = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(0);
  const runChanges = useRef<Change[]>([]);

  const notify = useCallback((tone: "info" | "error" | "success", text: string) => {
    setToast({ tone, text });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === "error" ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // ── persistence of manual edits ────────────────────────────────────────────
  const track = useCallback(async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    inFlight.current += 1;
    setSaveState("saving");
    try {
      const result = await work();
      inFlight.current -= 1;
      if (inFlight.current === 0) setSaveState("saved");
      return result;
    } catch (error) {
      inFlight.current -= 1;
      setSaveState("error");
      notify("error", message(error, "Your change could not be saved."));
      return undefined;
    }
  }, [notify]);

  const saveScreenNow = useCallback(
    (screenId: string) => {
      const timer = pendingScreens.current.get(screenId);
      if (timer) clearTimeout(timer);
      pendingScreens.current.delete(screenId);
      const screen = screensRef.current.find((s) => s.id === screenId);
      if (!screen?.spec) return Promise.resolve();
      return track(() => api(`/api/projects/${projectId}/screens/${screenId}`, { method: "PATCH", body: { name: screen.name, spec: screen.spec } }));
    },
    [projectId, track],
  );

  const saveTokensNow = useCallback(() => {
    if (pendingTokens.current) clearTimeout(pendingTokens.current);
    pendingTokens.current = null;
    const tokens = tokensRef.current;
    if (!tokens) return Promise.resolve();
    return track(async () => {
      const result = await api<{ designSystem: DesignSystemRecord }>(`/api/projects/${projectId}/design-system`, { method: "PUT", body: { tokens, enforceContrast: false } });
      setDesignSystem((current) => (current ? { ...result.designSystem, tokens: current.tokens } : result.designSystem));
    });
  }, [projectId, track]);

  const scheduleScreenSave = useCallback(
    (screenId: string) => {
      const existing = pendingScreens.current.get(screenId);
      if (existing) clearTimeout(existing);
      setSaveState("saving");
      pendingScreens.current.set(screenId, setTimeout(() => void saveScreenNow(screenId), 700));
    },
    [saveScreenNow],
  );

  const scheduleTokenSave = useCallback(() => {
    if (pendingTokens.current) clearTimeout(pendingTokens.current);
    setSaveState("saving");
    pendingTokens.current = setTimeout(() => void saveTokensNow(), 900);
  }, [saveTokensNow]);

  /** Write any debounced edits immediately (before AI runs, exports and unload). */
  const flushSaves = useCallback(async () => {
    const work: Promise<unknown>[] = [...pendingScreens.current.keys()].map((id) => saveScreenNow(id));
    if (pendingTokens.current) work.push(saveTokensNow());
    await Promise.all(work);
  }, [saveScreenNow, saveTokensNow]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (pendingScreens.current.size || pendingTokens.current || inFlight.current) {
        void flushSaves();
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [flushSaves]);

  // ── undo / redo ────────────────────────────────────────────────────────────
  const pushHistory = useCallback((entry: Omit<HistoryEntry, "at">) => {
    setHistory((current) => {
      const last = current.past[current.past.length - 1];
      const now = Date.now();
      // Typing in one field produces one undo step, not one per keystroke.
      if (entry.key && last?.key === entry.key && now - last.at < 1200 && last.changes.length === 1 && entry.changes.length === 1) {
        const merged = { ...last, at: now, changes: [{ ...last.changes[0], after: entry.changes[0].after } as Change] };
        return { past: [...current.past.slice(0, -1), merged], future: [] };
      }
      return { past: [...current.past.slice(-49), { ...entry, at: now }], future: [] };
    });
  }, []);

  const applyChanges = useCallback(
    (changes: Change[], direction: "before" | "after") => {
      for (const change of changes) {
        if (change.kind === "screen") {
          const spec = change[direction];
          setScreens((current) => current.map((s) => (s.id === change.screenId ? { ...s, spec, name: spec.name } : s)));
          screensRef.current = screensRef.current.map((s) => (s.id === change.screenId ? { ...s, spec, name: spec.name } : s));
          scheduleScreenSave(change.screenId);
        } else {
          const tokens = change[direction];
          setDesignSystem((current) => (current ? { ...current, tokens } : current));
          tokensRef.current = tokens;
          scheduleTokenSave();
        }
      }
    },
    [scheduleScreenSave, scheduleTokenSave],
  );

  const undo = useCallback(() => {
    setHistory((current) => {
      const entry = current.past[current.past.length - 1];
      if (!entry) return current;
      queueMicrotask(() => applyChanges([...entry.changes].reverse(), "before"));
      return { past: current.past.slice(0, -1), future: [entry, ...current.future] };
    });
  }, [applyChanges]);

  const redo = useCallback(() => {
    setHistory((current) => {
      const entry = current.future[0];
      if (!entry) return current;
      queueMicrotask(() => applyChanges(entry.changes, "after"));
      return { past: [...current.past, entry], future: current.future.slice(1) };
    });
  }, [applyChanges]);

  // ── manual editing ─────────────────────────────────────────────────────────
  const updateScreenSpec = useCallback(
    (screenId: string, update: (spec: ScreenSpec) => ScreenSpec, label: string, key?: string) => {
      const screen = screensRef.current.find((s) => s.id === screenId);
      if (!screen?.spec) return;
      const after = update(screen.spec);
      if (after === screen.spec) return;
      const next = screensRef.current.map((s) => (s.id === screenId ? { ...s, spec: after, name: after.name } : s));
      screensRef.current = next;
      setScreens(next);
      pushHistory({ label, key: key ? `${screenId}:${key}` : undefined, changes: [{ kind: "screen", screenId, before: screen.spec, after }] });
      scheduleScreenSave(screenId);
    },
    [pushHistory, scheduleScreenSave],
  );

  const updateComponent = useCallback(
    (screenId: string, componentId: string, patch: Partial<ComponentSpec>, key?: string) => {
      updateScreenSpec(
        screenId,
        (spec) => ({ ...spec, components: spec.components.map((c) => (c.id === componentId ? { ...c, ...patch } : c)) }),
        "Edit component",
        key ? `${componentId}:${key}` : undefined,
      );
    },
    [updateScreenSpec],
  );

  const removeComponent = useCallback(
    (screenId: string, componentId: string) => {
      const screen = screensRef.current.find((s) => s.id === screenId);
      if (!screen?.spec || screen.spec.components.length <= 1) {
        notify("info", "A screen needs at least one component.");
        return;
      }
      updateScreenSpec(screenId, (spec) => ({ ...spec, components: spec.components.filter((c) => c.id !== componentId) }), "Remove component");
      setSelectedComponentId(null);
    },
    [notify, updateScreenSpec],
  );

  const moveComponent = useCallback(
    (screenId: string, componentId: string, delta: -1 | 1) => {
      updateScreenSpec(
        screenId,
        (spec) => {
          const index = spec.components.findIndex((c) => c.id === componentId);
          const target = index + delta;
          if (index < 0 || target < 0 || target >= spec.components.length) return spec;
          const components = [...spec.components];
          [components[index], components[target]] = [components[target], components[index]];
          return { ...spec, components };
        },
        "Move component",
      );
    },
    [updateScreenSpec],
  );

  const renameScreen = useCallback(
    (screenId: string, name: string) => {
      const trimmed = name.trim().slice(0, 60);
      if (!trimmed) return;
      updateScreenSpec(screenId, (spec) => (spec.name === trimmed ? spec : { ...spec, name: trimmed }), "Rename screen", "name");
    },
    [updateScreenSpec],
  );

  const updateTokens = useCallback(
    (update: (tokens: DesignTokens) => DesignTokens, key?: string) => {
      const before = tokensRef.current;
      if (!before) return;
      const after = update(before);
      tokensRef.current = after;
      setDesignSystem((current) => (current ? { ...current, tokens: after } : current));
      pushHistory({ label: "Edit design system", key: key ? `tokens:${key}` : undefined, changes: [{ kind: "tokens", before, after }] });
      scheduleTokenSave();
    },
    [pushHistory, scheduleTokenSave],
  );

  const renameProject = useCallback(
    async (name: string) => {
      const trimmed = name.trim().slice(0, 120);
      if (!trimmed || trimmed === project.name) return;
      const previous = project;
      setProject({ ...project, name: trimmed });
      const result = await track(() => api<{ project: ProjectBundle["project"] }>(`/api/projects/${projectId}`, { method: "PATCH", body: { name: trimmed } }));
      if (!result) setProject(previous);
    },
    [project, projectId, track],
  );

  // ── data refresh ───────────────────────────────────────────────────────────
  const reload = useCallback(async () => {
    if (localMode) return;
    try {
      const bundle = await api<ProjectBundle>(`/api/projects/${projectId}`);
      setProject(bundle.project);
      setPrompts(bundle.prompts);
      setUxPlan(bundle.uxPlan);
      setDesignSystem(bundle.designSystem);
      setScreens(bundle.screens);
      screensRef.current = bundle.screens;
      tokensRef.current = bundle.designSystem?.tokens ?? null;
      setAssets(bundle.assets);
      setRuns(bundle.runs);
      setSelectedScreenId((current) => (current && bundle.screens.some((s) => s.id === current) ? current : (bundle.screens[0]?.id ?? null)));
    } catch (error) {
      notify("error", message(error, "The project could not be refreshed."));
    }
  }, [notify, projectId]);

  const loadVersions = useCallback(
    async (screenId: string | null) => {
      if (!screenId) {
        setVersions([]);
        return;
      }
      setVersionsLoading(true);
      try {
        const result = await api<{ versions: ScreenVersion[] }>(`/api/projects/${projectId}/screens/${screenId}/versions`);
        setVersions(result.versions);
      } catch {
        setVersions([]);
      } finally {
        setVersionsLoading(false);
      }
    },
    [localMode, projectId],
  );

  // ── AI runs ────────────────────────────────────────────────────────────────
  const handleEvent = useCallback((event: PipelineEvent) => {
    switch (event.type) {
      case "stage":
        setRun((current) => {
          if (!current) return current;
          const next: StageView = { stage: event.stage, label: event.label, status: event.status, detail: event.detail, done: event.done, total: event.total };
          const index = current.stages.findIndex((s) => s.stage === event.stage);
          const stages = index >= 0 ? current.stages.map((s, i) => (i === index ? { ...s, ...next, done: next.done ?? s.done, total: next.total ?? s.total } : s)) : [...current.stages, next];
          return { ...current, stages };
        });
        break;
      case "project":
        setProject(event.project);
        break;
      case "uxPlan":
        setUxPlan(event.uxPlan);
        break;
      case "designSystem": {
        const before = tokensRef.current;
        if (before) runChanges.current.push({ kind: "tokens", before, after: event.designSystem.tokens });
        tokensRef.current = event.designSystem.tokens;
        setDesignSystem(event.designSystem);
        break;
      }
      case "screen": {
        const existing = screensRef.current.find((s) => s.id === event.screen.id);
        if (existing?.spec && event.screen.spec) runChanges.current.push({ kind: "screen", screenId: existing.id, before: existing.spec, after: event.screen.spec });
        const next = existing ? screensRef.current.map((s) => (s.id === event.screen.id ? event.screen : s)) : [...screensRef.current, event.screen];
        next.sort((a, b) => a.position - b.position);
        screensRef.current = next;
        setScreens(next);
        setSelectedScreenId((current) => current ?? event.screen.id);
        break;
      }
      case "screenRemoved":
        screensRef.current = screensRef.current.filter((s) => s.id !== event.screenId);
        setScreens(screensRef.current);
        setSelectedScreenId((current) => (current === event.screenId ? (screensRef.current[0]?.id ?? null) : current));
        break;
      case "summary":
        setRun((current) => (current ? { ...current, summary: event.message } : current));
        break;
      case "error":
        setRun((current) => (current ? { ...current, error: { stage: event.stage, message: event.message, retryable: event.retryable, code: event.code } } : current));
        break;
      case "done":
        setRun((current) => (current ? { ...current, active: false } : current));
        break;
    }
  }, []);

  const startRun = useCallback(
    async (view: Pick<RunView, "kind" | "title">, path: string, body: unknown, retry: () => void, undoLabel?: string) => {
      if (abortRef.current) return;
      await flushSaves();
      const controller = new AbortController();
      abortRef.current = controller;
      runChanges.current = [];
      setRun({ ...view, active: true, stages: [], retry });
      let cancelled = false;
      try {
        const payload = localMode ? { ...(body as Record<string, unknown>), seedBundle: bundleRef.current } : body;
        await streamEvents(path, payload, handleEvent, controller.signal);
      } catch (error) {
        cancelled = error instanceof DOMException && error.name === "AbortError";
        setRun((current) =>
          current
            ? {
                ...current,
                active: false,
                error: cancelled
                  ? { stage: "cancelled", message: "Generation was cancelled. Completed stages are saved — you can resume.", retryable: true, code: "aborted" }
                  : { stage: (error as ClientApiError).stage ?? "request", message: message(error, "The request failed."), retryable: (error as ClientApiError).retryable ?? true, code: (error as ClientApiError).code ?? "error" },
              }
            : current,
        );
      } finally {
        abortRef.current = null;
        setRun((current) => (current ? { ...current, active: false } : current));
        if (undoLabel && runChanges.current.length) pushHistory({ label: undoLabel, changes: runChanges.current });
        runChanges.current = [];
        // Give the server a beat to finalise the run row after a client-side cancel.
        if (cancelled) await new Promise((resolve) => setTimeout(resolve, 600));
        await flushSaves(); // edits made while the run was streaming must not be lost by the refresh
        await reload();
      }
    },
    [flushSaves, handleEvent, localMode, pushHistory, reload],
  );

  const generate = useCallback(() => {
    void startRun({ kind: "generate", title: "Generating project" }, `/api/projects/${projectId}/generate`, {}, () => generate());
  }, [projectId, startRun]);

  const refine = useCallback(
    (instruction: string, focusScreenId?: string | null) => {
      void startRun(
        { kind: "refine", title: "Refining design" },
        `/api/projects/${projectId}/refine`,
        { instruction, focusScreenId: focusScreenId ?? undefined },
        () => refine(instruction, focusScreenId),
        "AI refinement",
      );
    },
    [projectId, startRun],
  );

  const regenerate = useCallback(
    (screenId: string, instruction?: string) => {
      const name = screensRef.current.find((s) => s.id === screenId)?.name ?? "screen";
      void startRun(
        { kind: "regenerate", title: `Regenerating ${name}` },
        `/api/projects/${projectId}/screens/${screenId}/regenerate`,
        { instruction: instruction || undefined },
        () => regenerate(screenId, instruction),
        "Regenerate screen",
      );
    },
    [projectId, startRun],
  );

  const addScreen = useCallback(
    (name: string, purpose: string) => {
      void startRun({ kind: "add_screen", title: `Adding ${name}` }, `/api/projects/${projectId}/screens`, { action: "add", name, purpose }, () => addScreen(name, purpose));
    },
    [projectId, startRun],
  );

  const critique = useCallback(() => {
    void startRun({ kind: "critique", title: "Reviewing design" }, `/api/projects/${projectId}/critique`, {}, () => critique());
  }, [projectId, startRun]);

  const cancelRun = useCallback(() => abortRef.current?.abort(), []);
  const dismissRun = useCallback(() => setRun((current) => (current?.active ? current : null)), []);

  // ── screen operations ──────────────────────────────────────────────────────
  const duplicateScreen = useCallback(
    async (screenId: string) => {
      await flushSaves();
      try {
        const result = await api<{ screen: ScreenRecord; screens: ScreenRecord[] }>(`/api/projects/${projectId}/screens`, { body: { action: "duplicate", screenId } });
        screensRef.current = result.screens;
        setScreens(result.screens);
        setSelectedScreenId(result.screen.id);
        setSelectedComponentId(null);
        notify("success", `Duplicated as “${result.screen.name}”.`);
      } catch (error) {
        notify("error", message(error, "The screen could not be duplicated."));
      }
    },
    [flushSaves, notify, projectId],
  );

  const deleteScreen = useCallback(
    async (screenId: string) => {
      const timer = pendingScreens.current.get(screenId);
      if (timer) clearTimeout(timer);
      pendingScreens.current.delete(screenId);
      try {
        await api(`/api/projects/${projectId}/screens/${screenId}`, { method: "DELETE" });
        screensRef.current = screensRef.current.filter((s) => s.id !== screenId);
        setScreens(screensRef.current);
        setSelectedScreenId((current) => (current === screenId ? (screensRef.current[0]?.id ?? null) : current));
        setSelectedComponentId(null);
        setHistory((current) => ({
          past: current.past.filter((e) => !e.changes.some((c) => c.kind === "screen" && c.screenId === screenId)),
          future: current.future.filter((e) => !e.changes.some((c) => c.kind === "screen" && c.screenId === screenId)),
        }));
        notify("info", "Screen deleted.");
      } catch (error) {
        notify("error", message(error, "The screen could not be deleted."));
      }
    },
    [notify, projectId],
  );

  const restoreVersion = useCallback(
    async (screenId: string, versionId: string) => {
      await flushSaves();
      const before = screensRef.current.find((s) => s.id === screenId)?.spec;
      try {
        const result = await api<{ screen: ScreenRecord; versions: ScreenVersion[] }>(`/api/projects/${projectId}/screens/${screenId}/versions`, { body: { versionId } });
        screensRef.current = screensRef.current.map((s) => (s.id === screenId ? result.screen : s));
        setScreens(screensRef.current);
        setVersions(result.versions);
        if (before && result.screen.spec) pushHistory({ label: "Restore version", changes: [{ kind: "screen", screenId, before, after: result.screen.spec }] });
        notify("success", "Version restored.");
      } catch (error) {
        notify("error", message(error, "The version could not be restored."));
      }
    },
    [flushSaves, notify, projectId, pushHistory],
  );

  const restoreDesignSystem = useCallback(
    (record: DesignSystemRecord) => {
      updateTokens(() => record.tokens);
      notify("success", `Design system v${record.version} restored.`);
    },
    [notify, updateTokens],
  );

  // ── images ─────────────────────────────────────────────────────────────────
  const generateImage = useCallback(
    async (slot: Pick<ImageSlot, "prompt" | "aspectRatio">, force = false): Promise<"ok" | "failed" | "fatal"> => {
      const key = hashPrompt(slot.prompt);
      setLoadingImages((current) => new Set(current).add(key));
      try {
        const result = await api<{ asset: AssetRecord }>(`/api/projects/${projectId}/assets`, { body: { prompt: slot.prompt, aspectRatio: slot.aspectRatio, force } });
        setAssets((current) => [...current.filter((a) => a.promptHash !== result.asset.promptHash), result.asset]);
        return "ok";
      } catch (error) {
        const code = error instanceof ClientApiError ? error.code : "error";
        setAssets((current) =>
          current.some((a) => a.promptHash === key && a.status === "ready")
            ? current
            : [...current.filter((a) => a.promptHash !== key), { id: `local-${key}`, projectId, prompt: slot.prompt, promptHash: key, aspectRatio: slot.aspectRatio, storagePath: null, mimeType: null, status: "failed", error: message(error, "Image generation failed."), model: null, updatedAt: new Date().toISOString() }],
        );
        notify("error", message(error, "Image generation failed."));
        // Quota / configuration problems will not fix themselves between images: stop the batch.
        return ["quota", "hourly_limit", "rate_limited", "not_configured", "auth", "model_not_found"].includes(code) ? "fatal" : "failed";
      } finally {
        setLoadingImages((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [notify, projectId],
  );

  const generateScreenImages = useCallback(
    async (screenId: string) => {
      const spec = screensRef.current.find((s) => s.id === screenId)?.spec;
      const ready = new Set(assets.filter((a) => a.status === "ready").map((a) => a.promptHash));
      const pending = collectImages(spec).filter((slot) => !ready.has(hashPrompt(slot.prompt)));
      if (!pending.length) {
        notify("info", "Every image on this screen is already generated.");
        return;
      }
      let made = 0;
      for (const slot of pending) {
        const outcome = await generateImage(slot);
        if (outcome === "ok") made += 1;
        if (outcome === "fatal") break;
      }
      if (made) notify("success", `${made} of ${pending.length} image${pending.length === 1 ? "" : "s"} generated.`);
    },
    [assets, generateImage, notify],
  );

  const assetViews = useMemo(() => {
    const map: Record<string, AssetView> = {};
    for (const asset of assets) {
      map[asset.promptHash] =
        asset.status === "ready" ? { status: "ready", url: `/api/assets/${asset.id}?v=${encodeURIComponent(asset.updatedAt)}` } : { status: asset.status };
    }
    for (const key of loadingImages) map[key] = { status: "loading" };
    return map;
  }, [assets, loadingImages]);

  const selectScreen = useCallback((screenId: string | null) => {
    setSelectedScreenId(screenId);
    setSelectedComponentId(null);
  }, []);

  const selectComponent = useCallback((screenId: string, componentId: string | null) => {
    setSelectedScreenId(screenId);
    setSelectedComponentId(componentId);
  }, []);

  return {
    projectId, project, prompts, uxPlan, designSystem, screens, assets, runs, assetViews, loadingImages,
    selectedScreenId, selectedComponentId, selectScreen, selectComponent,
    mode, setMode, device, setDevice,
    run, generate, refine, regenerate, addScreen, critique, cancelRun, dismissRun,
    saveState, flushSaves, toast, notify, dismissToast: () => setToast(null),
    canUndo: history.past.length > 0, canRedo: history.future.length > 0, undo, redo,
    undoLabel: history.past[history.past.length - 1]?.label, redoLabel: history.future[0]?.label,
    updateComponent, removeComponent, moveComponent, renameScreen, updateTokens, renameProject,
    duplicateScreen, deleteScreen, restoreVersion, restoreDesignSystem,
    versions, versionsLoading, loadVersions,
    generateImage, generateScreenImages, reload,
  };
}

export type Studio = ReturnType<typeof useStudio>;
