"use client";

import { ArrowUpRight, LoaderCircle, Monitor, Smartphone, Tablet, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { ClientApiError, api } from "@/lib/client-api";
import { listLocalProjectSummaries, removeLocalProject, saveLocalProjectBundle } from "@/lib/local-store";
import { promptInputSchema } from "@/lib/schemas/design";
import type { Project, ProjectSummary } from "@/lib/types";

const STATUS: Record<ProjectSummary["status"], { label: string; dot: string }> = {
  draft: { label: "Draft", dot: "bg-faint" },
  generating: { label: "Generating", dot: "bg-flare animate-pulse" },
  ready: { label: "Ready", dot: "bg-ok" },
  failed: { label: "Needs retry", dot: "bg-bad" },
};

const PLATFORM_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Monitor };

function relativeTime(iso: string): string {
  const seconds = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const units: [number, string][] = [[60, "s"], [60, "m"], [24, "h"], [30, "d"], [12, "mo"]];
  let value = seconds;
  let unit = "s";
  for (const [size, name] of units) {
    unit = name;
    if (value < size) break;
    value = Math.floor(value / size);
    if (name === "mo") unit = "y";
  }
  return unit === "s" ? "just now" : `${value}${unit} ago`;
}

const subscribe = () => () => {};

export function ProjectsClient({ initialProjects, initialPrompt, loadError, localMode = false }: { initialProjects: ProjectSummary[]; initialPrompt: string; loadError: string | null; localMode?: boolean }) {
  const router = useRouter();
  const id = useId();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [projects, setProjects] = useState(initialProjects);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const visibleProjects = useMemo(() => {
    if (!localMode || !hydrated) return projects;
    const stored = listLocalProjectSummaries();
    if (!stored.length) return projects;
    const merged = new Map(projects.map((p) => [p.id, p]));
    for (const item of stored) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }
    return [...merged.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [hydrated, localMode, projects]);

  const create = async () => {
    const parsed = promptInputSchema.safeParse(prompt);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const { project } = await api<{ project: Project }>("/api/projects", { body: { prompt: parsed.data } });
      if (localMode) {
        saveLocalProjectBundle({
          project,
          prompts: [{ id: crypto.randomUUID(), projectId: project.id, kind: "initial", content: parsed.data, screenId: null, createdAt: project.createdAt }],
          uxPlan: null,
          designSystem: null,
          screens: [],
          assets: [],
          runs: [],
        });
      }
      router.push(`/studio/${project.id}`);
    } catch (caught) {
      setError(caught instanceof ClientApiError ? caught.message : "The project could not be created.");
      setCreating(false);
    }
  };

  const remove = async (projectId: string) => {
    setDeleting(projectId);
    try {
      await api(`/api/projects/${projectId}`, { method: "DELETE" }).catch((err) => {
        if (!(localMode && err instanceof ClientApiError && err.status === 404)) throw err;
      });
      if (localMode) removeLocalProject(projectId);
      setProjects((current) => current.filter((p) => p.id !== projectId));
    } catch (caught) {
      setError(caught instanceof ClientApiError ? caught.message : "The project could not be deleted.");
    } finally {
      setDeleting(null);
      setConfirming(null);
    }
  };

  return (
    <>
      <section aria-labelledby={`${id}-new`}>
        <p className="label-mono">New project</p>
        <h1 id={`${id}-new`} className="mt-3 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-[0.98] tracking-[-0.01em]">What are we designing?</h1>
        <form
          className="crop-marks mt-7 rounded-2xl border border-line bg-panel p-2 transition-colors focus-within:border-faint"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <label htmlFor={`${id}-prompt`} className="sr-only">Describe the product</label>
          <textarea
            id={`${id}-prompt`}
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void create();
            }}
            autoFocus={Boolean(initialPrompt)}
            rows={3}
            maxLength={2000}
            placeholder="Describe the product, its audience and the screens you need…"
            className="block w-full resize-none bg-transparent px-4 pb-2 pt-3 text-[16px] leading-relaxed outline-none placeholder:text-faint"
          />
          <div className="flex items-center justify-between gap-3 px-2 pb-1">
            <span className="pl-2 font-mono text-[11px] text-faint">{prompt.trim().length} / 2000</span>
            <button type="submit" disabled={creating} className="inline-flex h-10 items-center gap-2 rounded-xl bg-flare px-4 text-sm font-semibold text-on-flare transition-[filter] hover:brightness-110 disabled:opacity-60">
              {creating ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : null}
              {creating ? "Creating…" : "Generate design"}
              {!creating && <ArrowUpRight size={16} aria-hidden />}
            </button>
          </div>
        </form>
        <p role="alert" className="mt-2 min-h-5 text-sm text-bad">{error ?? loadError}</p>
      </section>

      <section aria-labelledby={`${id}-list`} className="mt-12">
        <div className="flex items-baseline justify-between border-b border-line pb-3">
          <h2 id={`${id}-list`} className="label-mono">Your projects</h2>
          <span className="font-mono text-[11px] text-faint">{visibleProjects.length}</span>
        </div>

        {visibleProjects.length === 0 ? (
          <div className="dot-grid mt-6 grid place-items-center rounded-2xl border border-dashed border-line px-6 py-20 text-center">
            <div>
              <p className="font-display text-3xl">Nothing on the canvas yet.</p>
              <p className="mx-auto mt-2 max-w-[38ch] text-sm leading-relaxed text-muted">Describe a product above and PixelPilot will plan it, build a design system and render every screen.</p>
            </div>
          </div>
        ) : (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleProjects.map((project) => {
              const status = STATUS[project.status];
              const PlatformIcon = PLATFORM_ICON[project.platform] ?? Smartphone;
              return (
                <li key={project.id} className="group relative flex flex-col rounded-2xl border border-line bg-panel transition-colors hover:border-faint">
                  <Link href={`/studio/${project.id}`} className="flex flex-1 flex-col p-5 focus-visible:rounded-2xl">
                    <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">
                      <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                      {status.label}
                      <span className="ml-auto flex items-center gap-1.5 normal-case tracking-normal">
                        <PlatformIcon size={13} aria-hidden /> {project.screenCount} {project.screenCount === 1 ? "screen" : "screens"}
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-[1.9rem] leading-[1.02]">{project.name}</h3>
                    <p className="mt-1 text-sm text-muted">{project.appType ?? "Not generated yet"}</p>
                    {project.prompt && <p className="mt-4 line-clamp-3 text-[13.5px] leading-relaxed text-faint">{project.prompt}</p>}
                    <p className="mt-auto pt-5 font-mono text-[11px] text-faint">Updated {relativeTime(project.updatedAt)}</p>
                  </Link>
                  <div className="absolute bottom-3.5 right-3.5">
                    {confirming === project.id ? (
                      <span className="flex items-center gap-1.5 rounded-lg border border-line bg-raised p-1 text-xs">
                        <button onClick={() => void remove(project.id)} disabled={deleting === project.id} className="rounded-md bg-bad/15 px-2.5 py-1.5 font-medium text-bad hover:bg-bad/25">
                          {deleting === project.id ? "Deleting…" : "Delete"}
                        </button>
                        <button onClick={() => setConfirming(null)} className="rounded-md px-2.5 py-1.5 text-muted hover:text-fg">Cancel</button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirming(project.id)}
                        aria-label={`Delete ${project.name}`}
                        className="grid h-8 w-8 place-items-center rounded-lg text-faint opacity-0 transition-[opacity,color] hover:bg-raised hover:text-bad focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
