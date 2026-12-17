"use client";

import { Copy, ImageIcon, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { hashPrompt } from "@/lib/hash";
import type { ScreenVersion } from "@/lib/types";
import { EmptyHint, IconButton, PanelTabs, Section, SmallButton, cx, timeAgo } from "./ui";
import { collectImages, type Studio } from "./useStudio";

type Tab = "screens" | "brief" | "history";

const SOURCE_LABEL: Record<ScreenVersion["source"], string> = {
  generate: "Generated", refine: "AI refinement", regenerate: "Regenerated", edit: "Manual edit", restore: "Restored", duplicate: "Duplicated",
};

export function LeftPanel({ studio, onFocusScreen, onCompare }: { studio: Studio; onFocusScreen: (screenId: string) => void; onCompare: (version: ScreenVersion) => void }) {
  const [tab, setTab] = useState<Tab>("screens");
  return (
    <aside className="flex h-full w-[272px] flex-none flex-col border-r border-line bg-panel" aria-label="Project navigation">
      <PanelTabs
        label="Project navigation"
        value={tab}
        onChange={setTab}
        tabs={[{ value: "screens", label: "Screens", badge: studio.screens.length || undefined }, { value: "brief", label: "Brief" }, { value: "history", label: "History" }]}
      />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        {tab === "screens" && <ScreensTab studio={studio} onFocusScreen={onFocusScreen} />}
        {tab === "brief" && <BriefTab studio={studio} onFocusScreen={onFocusScreen} />}
        {tab === "history" && <HistoryTab studio={studio} onCompare={onCompare} />}
      </div>
    </aside>
  );
}

function ScreensTab({ studio, onFocusScreen }: { studio: Studio; onFocusScreen: (screenId: string) => void }) {
  const { screens, selectedScreenId, run } = studio;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const busy = Boolean(run?.active);
  const generated = Boolean(studio.project.requirements && studio.designSystem);

  const selected = screens.find((s) => s.id === selectedScreenId);
  const images = useMemo(() => collectImages(selected?.spec), [selected?.spec]);
  const readyCount = images.filter((slot) => studio.assetViews[hashPrompt(slot.prompt)]?.status === "ready").length;
  const generatingImages = images.some((slot) => studio.loadingImages.has(hashPrompt(slot.prompt)));

  const commitRename = (screenId: string) => {
    studio.renameScreen(screenId, draft);
    setEditing(null);
  };

  if (!screens.length) {
    return <EmptyHint title="No screens yet">Screens appear here as the UX planner maps out the product.</EmptyHint>;
  }

  return (
    <>
      <ul className="p-2" aria-label="Screens">
        {screens.map((screen, index) => {
          const active = screen.id === selectedScreenId;
          return (
            <li key={screen.id} className={cx("group rounded-lg", active && "bg-raised")}>
              <div className="flex items-center gap-2.5 px-2.5 py-2">
                <span className={cx("w-5 flex-none font-mono text-[10.5px]", active ? "text-sky" : "text-faint")}>{String(index + 1).padStart(2, "0")}</span>
                {editing === screen.id ? (
                  <input
                    autoFocus
                    value={draft}
                    aria-label="Screen name"
                    maxLength={60}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commitRename(screen.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(screen.id);
                      if (e.key === "Escape") setEditing(null);
                    }}
                    className="h-6 min-w-0 flex-1 rounded border border-sky/60 bg-ink px-1.5 text-[13px] outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-[13px] text-fg"
                    onClick={() => {
                      studio.selectScreen(screen.id);
                      onFocusScreen(screen.id);
                    }}
                    onDoubleClick={() => {
                      if (!screen.spec) return;
                      setDraft(screen.name);
                      setEditing(screen.id);
                    }}
                    title="Click to select · double-click to rename"
                  >
                    {screen.name}
                  </button>
                )}
                <span
                  className={cx("h-1.5 w-1.5 flex-none rounded-full", screen.status === "ready" ? "bg-ok" : screen.status === "wireframe" ? "bg-warn" : screen.status === "failed" ? "bg-bad" : "bg-faint")}
                  title={screen.status === "ready" ? "High fidelity ready" : screen.status === "wireframe" ? "Wireframe only" : screen.status === "failed" ? "Failed" : "Planned"}
                />
              </div>
              {active && screen.spec && (
                <div className="flex items-center gap-0.5 px-2 pb-2 pl-9">
                  {confirming === screen.id ? (
                    <>
                      <SmallButton tone="danger" onClick={() => { setConfirming(null); void studio.deleteScreen(screen.id); }}>Delete screen</SmallButton>
                      <SmallButton onClick={() => setConfirming(null)}>Cancel</SmallButton>
                    </>
                  ) : (
                    <>
                      <IconButton label="Regenerate this screen with AI" disabled={busy} onClick={() => studio.regenerate(screen.id)} className="h-7 w-7"><RefreshCw size={14} /></IconButton>
                      <IconButton label="Duplicate screen" disabled={busy} onClick={() => void studio.duplicateScreen(screen.id)} className="h-7 w-7"><Copy size={14} /></IconButton>
                      <IconButton label="Delete screen" disabled={busy || screens.length <= 1} onClick={() => setConfirming(screen.id)} className="h-7 w-7"><Trash2 size={14} /></IconButton>
                      <span className="ml-auto font-mono text-[10px] text-faint">{screen.spec.components.length} blocks</span>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-line-soft p-3">
        {adding ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim().length < 2 || purpose.trim().length < 5) return;
              studio.addScreen(name.trim(), purpose.trim());
              setAdding(false);
              setName("");
              setPurpose("");
            }}
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Screen name, e.g. Favourites" aria-label="New screen name" className="h-8 w-full rounded-md border border-line bg-ink px-2.5 text-[13px] outline-none focus:border-sky/70" />
            <textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={300} rows={2} placeholder="What is it for?" aria-label="New screen purpose" className="w-full resize-none rounded-md border border-line bg-ink px-2.5 py-2 text-[13px] leading-snug outline-none focus:border-sky/70" />
            <div className="flex gap-2">
              <SmallButton tone="primary" type="submit" disabled={name.trim().length < 2 || purpose.trim().length < 5}>Generate screen</SmallButton>
              <SmallButton onClick={() => setAdding(false)}>Cancel</SmallButton>
            </div>
          </form>
        ) : (
          <button
            type="button"
            disabled={busy || !generated}
            onClick={() => setAdding(true)}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line text-[12.5px] text-muted transition-colors hover:border-faint hover:text-fg disabled:opacity-40"
          >
            <Plus size={14} aria-hidden /> Add screen
          </button>
        )}
      </div>

      {selected?.spec && images.length > 0 && (
        <Section title="Images on this screen">
          <div className="flex items-center gap-3">
            <ImageIcon size={15} className="flex-none text-faint" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] text-fg">{readyCount} of {images.length} generated</div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-ok transition-[width]" style={{ width: `${(readyCount / images.length) * 100}%` }} /></div>
            </div>
          </div>
          {readyCount < images.length && (
            <>
              <p className="mt-2 text-[11.5px] leading-relaxed text-faint">Pending images show a placeholder. Text and controls stay real UI either way.</p>
              <SmallButton className="mt-2.5 w-full" disabled={generatingImages} onClick={() => void studio.generateScreenImages(selected.id)}>
                {generatingImages ? "Generating…" : `Generate ${images.length - readyCount} image${images.length - readyCount === 1 ? "" : "s"}`}
              </SmallButton>
            </>
          )}
        </Section>
      )}
    </>
  );
}

function BriefTab({ studio, onFocusScreen }: { studio: Studio; onFocusScreen: (screenId: string) => void }) {
  const { project, prompts, uxPlan, screens } = studio;
  const r = project.requirements;
  const initial = prompts.find((p) => p.kind === "initial");
  const followUps = prompts.filter((p) => p.kind !== "initial");
  const bySlug = (slug: string) => screens.find((s) => s.slug === slug);

  return (
    <>
      <Section title="Original prompt">
        <p className="text-[13px] leading-relaxed text-fg/90">{initial?.content ?? "—"}</p>
      </Section>

      {!r ? (
        <EmptyHint title="No brief yet">The requirement analyzer writes the brief as the first stage of generation.</EmptyHint>
      ) : (
        <>
          <Section title="Requirements">
            <p className="text-[13px] leading-relaxed text-muted">{r.summary}</p>
            <dl className="mt-3 space-y-1.5 text-[12.5px]">
              <div className="flex justify-between gap-3"><dt className="text-faint">Type</dt><dd className="text-right text-fg">{r.appType}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-faint">Platform</dt><dd className="capitalize text-fg">{r.platform}</dd></div>
              <div className="flex justify-between gap-3"><dt className="flex-none text-faint">Mood</dt><dd className="text-right text-fg">{r.designPreferences.mood}</dd></div>
            </dl>
            <BriefList title="Audience" items={r.targetAudience} />
            <BriefList title="User goals" items={r.userGoals} />
            <BriefList title="Features" items={r.features} />
          </Section>

          {uxPlan && (
            <>
              <Section title="Sitemap">
                <ol className="space-y-px">
                  {uxPlan.sitemap.map((node, index) => {
                    const screen = bySlug(node.slug);
                    return (
                      <li key={node.slug}>
                        <button
                          type="button"
                          disabled={!screen}
                          onClick={() => {
                            if (!screen) return;
                            studio.selectScreen(screen.id);
                            onFocusScreen(screen.id);
                          }}
                          className="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised disabled:opacity-50"
                          style={{ paddingLeft: node.parent ? 22 : 8 }}
                        >
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono text-[10px] text-faint">{String(index + 1).padStart(2, "0")}</span>
                            <span className="text-[13px] text-fg">{node.name}</span>
                            <span className="ml-auto font-mono text-[10px] text-faint">{node.screenType}</span>
                          </div>
                          {node.linksTo && node.linksTo.length > 0 && <div className="mt-0.5 truncate pl-6 font-mono text-[10.5px] text-faint">→ {node.linksTo.join(", ")}</div>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </Section>

              <Section title="Navigation">
                <p className="text-[12.5px] text-fg"><span className="font-mono text-[11px] text-flare">{uxPlan.navigation.pattern}</span></p>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{uxPlan.navigation.rationale}</p>
              </Section>

              <Section title="Personas">
                <div className="space-y-4">
                  {uxPlan.personas.map((persona) => (
                    <div key={persona.name}>
                      <div className="text-[13px] text-fg">{persona.name}</div>
                      <div className="text-[12px] text-faint">{persona.role}</div>
                      <ul className="mt-1.5 space-y-1 text-[12.5px] leading-snug text-muted">
                        {persona.goals.map((goal) => <li key={goal} className="flex gap-2"><span className="text-ok">+</span>{goal}</li>)}
                        {persona.frustrations.map((item) => <li key={item} className="flex gap-2"><span className="text-bad">–</span>{item}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="User journeys">
                <div className="space-y-4">
                  {uxPlan.journeys.map((journey) => (
                    <div key={journey.name}>
                      <div className="text-[13px] text-fg">{journey.name}</div>
                      <ol className="mt-1.5 space-y-1 border-l border-line pl-3 text-[12.5px] leading-snug text-muted">
                        {journey.steps.map((step, index) => (
                          <li key={index}>{step.action}{step.screen && <span className="ml-1.5 font-mono text-[10.5px] text-faint">{step.screen}</span>}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Information architecture">
                <div className="space-y-3">
                  {uxPlan.informationArchitecture.map((section) => (
                    <div key={section.section}>
                      <div className="text-[13px] text-fg">{section.section}</div>
                      <p className="text-[12.5px] leading-snug text-muted">{section.description}</p>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Accessibility">
                <ul className="space-y-1.5 text-[12.5px] leading-snug text-muted">
                  {uxPlan.accessibility.map((item) => <li key={item} className="flex gap-2"><span className="text-faint">·</span>{item}</li>)}
                </ul>
              </Section>
            </>
          )}
        </>
      )}

      {followUps.length > 0 && (
        <Section title="Prompt history">
          <ol className="space-y-3">
            {followUps.slice().reverse().map((prompt) => (
              <li key={prompt.id}>
                <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-faint">{prompt.kind.replace("_", " ")} · {timeAgo(prompt.createdAt)}</div>
                <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{prompt.content}</p>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </>
  );
}

function BriefList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 text-[11.5px] text-faint">{title}</div>
      <ul className="space-y-1 text-[12.5px] leading-snug text-muted">
        {items.map((item) => <li key={item} className="flex gap-2"><span className="text-faint">·</span>{item}</li>)}
      </ul>
    </div>
  );
}

function HistoryTab({ studio, onCompare }: { studio: Studio; onCompare: (version: ScreenVersion) => void }) {
  const { selectedScreenId, screens, versions, versionsLoading, loadVersions, runs } = studio;
  const screen = screens.find((s) => s.id === selectedScreenId);
  const updatedAt = screen?.updatedAt;

  useEffect(() => {
    void loadVersions(selectedScreenId);
  }, [loadVersions, selectedScreenId, updatedAt, studio.saveState === "saved"]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh after each save

  return (
    <>
      <Section title={screen ? `Versions · ${screen.name}` : "Versions"}>
        {!screen ? (
          <p className="text-[12.5px] text-faint">Select a screen to see its versions.</p>
        ) : versionsLoading && !versions.length ? (
          <p className="text-[12.5px] text-faint">Loading…</p>
        ) : !versions.length ? (
          <p className="text-[12.5px] text-faint">No versions recorded yet.</p>
        ) : (
          <ol className="-mx-2">
            {versions.map((version, index) => (
              <li key={version.id}>
                <button type="button" onClick={() => onCompare(version)} className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-raised">
                  <span className={cx("mt-0.5 flex-none font-mono text-[10.5px]", index === 0 ? "text-ok" : "text-faint")}>v{version.version}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-fg">{version.label || SOURCE_LABEL[version.source]}</span>
                    <span className="block font-mono text-[10.5px] text-faint">{SOURCE_LABEL[version.source]} · {timeAgo(version.createdAt)}{index === 0 ? " · latest" : ""}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {versions.length > 0 && <p className="mt-2 text-[11.5px] leading-relaxed text-faint">Select a version to compare it with the current screen and restore it.</p>}
      </Section>

      <Section title="Generation runs">
        {!runs.length ? (
          <p className="text-[12.5px] text-faint">No runs yet.</p>
        ) : (
          <ol className="space-y-2.5">
            {runs.map((item) => (
              <li key={item.id} className="flex items-start gap-2.5">
                <span className={cx("mt-1.5 h-1.5 w-1.5 flex-none rounded-full", item.status === "succeeded" ? "bg-ok" : item.status === "failed" ? "bg-bad" : item.status === "cancelled" ? "bg-warn" : "animate-pulse bg-flare")} />
                <div className="min-w-0">
                  <div className="text-[12.5px] capitalize text-fg">{item.kind.replace("_", " ")} <span className="text-faint">· {item.status}</span></div>
                  <div className="font-mono text-[10.5px] text-faint">{timeAgo(item.startedAt)}{item.failedStage ? ` · failed at ${item.failedStage}` : ""}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}
