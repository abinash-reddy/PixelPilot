"use client";

import { Check, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScreenPreview } from "@/components/renderer/ScreenPreview";
import { EXAMPLES } from "@/lib/examples";

const STAGES = [
  { key: "analyze", label: "Requirement analyzer" },
  { key: "ux", label: "UX planner" },
  { key: "system", label: "Design system" },
  { key: "wire", label: "Wireframes" },
  { key: "hifi", label: "High-fidelity UI" },
  { key: "critic", label: "Design critic" },
] as const;

const TYPE_MS = 1500;
const STAGE_MS = 950;

/**
 * Prompt-to-design demonstration. Plays through the real pipeline stages using
 * a hand-authored example project and the production ScreenRenderer, so what
 * visitors see is the actual output format — not a video or screenshot.
 */
export function PipelineDemo() {
  const [exampleIndex, setExampleIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const example = EXAMPLES[exampleIndex];
  const total = TYPE_MS + STAGE_MS * STAGES.length + 200;

  // Start when scrolled into view; jump to the end for reduced-motion users.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const frame = requestAnimationFrame(() => setElapsed(total));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setPlaying(true);
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [total]);

  useEffect(() => {
    if (!playing) return;
    const started = performance.now() - elapsed;
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(total, now - started);
      setElapsed(next);
      if (next < total) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when playback toggles
  }, [playing, total]);

  const replay = (index = exampleIndex) => {
    setExampleIndex(index);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setElapsed(total);
      return;
    }
    setElapsed(0);
    setPlaying(false);
    requestAnimationFrame(() => setPlaying(true));
  };

  const typed = example.prompt.slice(0, Math.ceil((Math.min(elapsed, TYPE_MS) / TYPE_MS) * example.prompt.length));
  const stageProgress = Math.max(0, elapsed - TYPE_MS) / STAGE_MS; // 0..6
  const stageState = (index: number) => (stageProgress >= index + 1 ? "done" : stageProgress > index ? "running" : "idle");
  const showWire = stageProgress > 3;
  const showHiFi = stageProgress >= 5;
  const done = stageProgress >= STAGES.length;

  const outputs = useMemo(() => {
    const r = example.requirements;
    return [
      `${r.projectName} · ${r.platform} · ${r.features.length} features`,
      `${example.screens.length} screens · ${r.platform === "mobile" ? "bottom tabs" : example.screens[0].layout.structure === "sidebar" ? "sidebar" : "top navigation"}`,
      `${example.tokens.typography.headingFont} / ${example.tokens.typography.bodyFont}`,
      `${example.screens.reduce((n, s) => n + s.components.length, 0)} components placed`,
      "Tokens applied · content written",
      "Consistency, a11y and navigation reviewed",
    ];
  }, [example]);

  const mobile = example.requirements.platform === "mobile";

  return (
    <div ref={root} className="overflow-hidden rounded-2xl border border-line bg-panel">
      {/* window bar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div role="tablist" aria-label="Example prompt" className="flex gap-1 rounded-lg bg-ink p-1">
          {EXAMPLES.map((item, index) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={index === exampleIndex}
              onClick={() => replay(index)}
              className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${index === exampleIndex ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}
            >
              {item.requirements.appType.replace(/ (mobile app|website|dashboard)$/i, "")}
            </button>
          ))}
        </div>
        <span className="label-mono ml-auto hidden sm:block">Live render · not a recording</span>
        <button onClick={() => replay()} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[12px] text-muted transition-colors hover:border-faint hover:text-fg">
          <RotateCcw size={13} aria-hidden /> Replay
        </button>
      </div>

      <div className="grid lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* flight plan */}
        <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
          <div className="label-mono">Prompt</div>
          <p className="mt-2 min-h-[7.5rem] text-[14px] leading-relaxed text-fg" aria-live="off">
            {typed}
            {elapsed < TYPE_MS && <span className="ml-0.5 inline-block h-4 w-[7px] translate-y-0.5 animate-blink bg-flare" />}
          </p>

          <div className="label-mono mt-5">Flight plan</div>
          <ol className="mt-3 space-y-px">
            {STAGES.map((stage, index) => {
              const state = stageState(index);
              return (
                <li key={stage.key} className={`flex items-start gap-3 rounded-lg px-2.5 py-2 transition-colors duration-300 ${state === "running" ? "bg-raised" : ""}`}>
                  <span
                    className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full border font-mono text-[10px] transition-colors duration-300 ${
                      state === "done" ? "border-ok/50 bg-ok/15 text-ok" : state === "running" ? "border-flare text-flare" : "border-line text-faint"
                    }`}
                  >
                    {state === "done" ? <Check size={11} strokeWidth={3} aria-hidden /> : index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className={`text-[13.5px] transition-colors ${state === "idle" ? "text-faint" : "text-fg"}`}>{stage.label}</div>
                    <div className={`truncate font-mono text-[11px] transition-opacity duration-500 ${state === "done" ? "text-muted opacity-100" : "opacity-0"}`}>
                      {index === 2 && state === "done" ? (
                        <span className="inline-flex items-center gap-1.5">
                          {[example.tokens.colors.primary, example.tokens.colors.accent, example.tokens.colors.background, example.tokens.colors.text].map((color) => (
                            <i key={color} className="inline-block h-2.5 w-2.5 rounded-sm ring-1 ring-white/10" style={{ background: color }} />
                          ))}
                          {outputs[index]}
                        </span>
                      ) : (
                        outputs[index]
                      )}
                    </div>
                    {state === "running" && <div className="shimmer-line mt-1.5 h-px w-full" />}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* canvas */}
        <div className="dot-grid relative min-h-[420px] overflow-hidden bg-ink p-5 sm:p-8">
          <div className="label-mono absolute left-5 top-4 flex items-center gap-2 sm:left-8">
            <span className={`h-1.5 w-1.5 rounded-full ${done ? "bg-ok" : showWire ? "bg-flare" : "bg-faint"}`} />
            {done ? "Ready" : showHiFi ? "High fidelity" : showWire ? "Wireframes" : "Canvas"}
          </div>

          {!showWire && (
            <div className="grid h-full min-h-[360px] place-items-center">
              <p className="max-w-[26ch] text-center text-sm text-faint">Screens appear here once the UX plan and design system are ready.</p>
            </div>
          )}

          {showWire && (
            <div className={`mt-8 grid items-start gap-5 ${mobile ? "mx-auto max-w-[640px] grid-cols-3" : "grid-cols-1 md:grid-cols-[1.9fr_1fr]"}`}>
              {example.screens.slice(0, 3).map((screen, index) => (
                <figure
                  key={`${example.id}-${screen.slug}`}
                  className={`animate-rise ${!mobile && index === 0 ? "md:row-span-2" : ""} ${!mobile && index > 0 ? "hidden md:block" : ""}`}
                  style={{ animationDelay: `${index * 110}ms` }}
                >
                  <div className={`artboard relative overflow-hidden ${mobile ? "rounded-[18px]" : "rounded-md"}`}>
                    <ScreenPreview spec={screen} tokens={example.tokens} mode="wireframe" maxHeight={mobile ? 420 : index === 0 ? 420 : 196} />
                    <div className={`absolute inset-0 transition-opacity duration-700 ${showHiFi ? "opacity-100" : "opacity-0"}`}>
                      <ScreenPreview spec={screen} tokens={example.tokens} mode="hifi" maxHeight={mobile ? 420 : index === 0 ? 420 : 196} />
                    </div>
                  </div>
                  <figcaption className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">
                    {String(index + 1).padStart(2, "0")} · {screen.name}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
