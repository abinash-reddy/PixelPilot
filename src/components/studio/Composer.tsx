"use client";

import { ArrowUp, Check, CircleAlert, LoaderCircle, Square, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { instructionInputSchema } from "@/lib/schemas/design";
import { cx } from "./ui";
import type { RunView, Studio } from "./useStudio";

const GENERATION_PLAN = [
  ["analyze", "Requirement analyzer"],
  ["ux-plan", "UX planner"],
  ["design-system", "Design system"],
  ["wireframes", "Wireframes"],
  ["hifi", "High-fidelity UI"],
  ["critique", "Design critic"],
] as const;

const IDEAS = ["Make the primary colour deep teal", "Add a promo banner at the top", "Tighten the spacing and use sharper corners", "Rewrite the copy to sound more premium"];

/** Stage-by-stage progress for the active (or just finished) run. */
function RunCard({ run, onCancel, onDismiss }: { run: RunView; onCancel: () => void; onDismiss: () => void }) {
  // For a full generation show the whole flight plan up front; other runs list stages as they start.
  const rows =
    run.kind === "generate"
      ? GENERATION_PLAN.map(([stage, label]) => run.stages.find((s) => s.stage === stage) ?? { stage, label, status: "pending" as const })
      : run.stages;
  const failed = Boolean(run.error);

  return (
    <div className="mb-2 animate-fade rounded-2xl border border-line bg-panel/95 p-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur" role="status" aria-live="polite" data-testid="run-card">
      <div className="flex items-center gap-2.5">
        {run.active ? <LoaderCircle size={15} className="animate-spin text-flare" aria-hidden /> : failed ? <CircleAlert size={15} className="text-bad" aria-hidden /> : <Check size={15} className="text-ok" aria-hidden />}
        <span className="text-[13px] font-medium text-fg">{run.active ? run.title : failed ? (run.error?.code === "aborted" ? "Cancelled" : "Stopped") : "Done"}</span>
        {run.active ? (
          <button type="button" onClick={onCancel} className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12px] text-muted transition-colors hover:border-faint hover:text-fg">
            <Square size={10} aria-hidden /> Cancel
          </button>
        ) : (
          <button type="button" onClick={onDismiss} aria-label="Dismiss" className="ml-auto grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-hover hover:text-fg">
            <X size={14} aria-hidden />
          </button>
        )}
      </div>

      {run.summary && <p className="mt-2.5 text-[13px] leading-relaxed text-muted">{run.summary}</p>}

      {rows.length > 0 && (
        <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {rows.map((row, index) => {
            const status = row.status;
            const progress = "total" in row && row.total ? `${row.done ?? 0}/${row.total}` : null;
            return (
              <li key={row.stage} className="flex items-center gap-2.5 text-[12.5px]">
                <span
                  className={cx(
                    "grid h-[18px] w-[18px] flex-none place-items-center rounded-full border font-mono text-[9.5px]",
                    status === "done" || status === "skipped" ? "border-ok/50 bg-ok/15 text-ok" : status === "running" ? "border-flare text-flare" : status === "failed" ? "border-bad/60 bg-bad/15 text-bad" : "border-line text-faint",
                  )}
                >
                  {status === "done" || status === "skipped" ? <Check size={10} strokeWidth={3} aria-hidden /> : status === "failed" ? "!" : index + 1}
                </span>
                <span className={cx("truncate", status === "pending" ? "text-faint" : "text-fg")}>{row.label}</span>
                <span className="ml-auto flex-none font-mono text-[10.5px] text-faint">
                  {status === "running" ? (progress ?? "running") : status === "skipped" ? "saved" : status === "failed" ? "failed" : status === "done" ? (progress ?? "") : ""}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {run.error && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-bad/25 bg-bad/10 px-3 py-2.5" role="alert">
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-fg">
            {run.error.code !== "aborted" && run.error.stage && !["request", "setup", "internal"].includes(run.error.stage) && (
              <span className="mr-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-bad">{run.error.stage}</span>
            )}
            {run.error.message}
          </p>
          {run.error.retryable && run.retry && (
            <button type="button" onClick={run.retry} className="h-7 flex-none rounded-md bg-fg px-3 text-[12px] font-medium text-ink hover:opacity-90">
              {run.kind === "generate" ? "Resume" : "Retry"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The AI refinement assistant: floating prompt bar plus live run progress. */
export function Composer({ studio }: { studio: Studio }) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [scope, setScope] = useState<"screen" | "project">("screen");
  const [error, setError] = useState<string | null>(null);
  const { run, screens, selectedScreenId } = studio;
  const busy = Boolean(run?.active);
  const generated = Boolean(studio.project.requirements && studio.designSystem && screens.some((s) => s.spec));
  const selected = screens.find((s) => s.id === selectedScreenId && s.spec);
  const focus = scope === "screen" ? selected : undefined;

  const submit = () => {
    const parsed = instructionInputSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError(null);
    studio.refine(parsed.data, focus?.id);
    setValue("");
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
      <div className="pointer-events-auto w-full max-w-[680px]">
        {run && <RunCard run={run} onCancel={studio.cancelRun} onDismiss={studio.dismissRun} />}

        {generated && !busy && !value && !run && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            {IDEAS.map((idea) => (
              <button key={idea} type="button" onClick={() => { setValue(idea); field.current?.focus(); }} className="flex-none rounded-full border border-line bg-panel/90 px-3 py-1.5 text-[12px] text-muted backdrop-blur transition-colors hover:border-faint hover:text-fg">
                {idea}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className={cx("rounded-2xl border bg-panel/95 p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur transition-colors focus-within:border-faint", error ? "border-bad/50" : "border-line")}
        >
          <label htmlFor={id} className="sr-only">Refine the design with AI</label>
          <textarea
            id={id}
            ref={field}
            value={value}
            rows={value.length > 70 || value.includes("\n") ? 3 : 1}
            maxLength={1000}
            disabled={!generated || busy}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={!generated ? "Refinement unlocks once the first screens are generated" : busy ? "Working…" : focus ? `Describe a change to “${focus.name}”…` : "Describe a change to the whole project…"}
            className="block w-full resize-none bg-transparent px-3 py-2 text-[14.5px] leading-relaxed text-fg outline-none placeholder:text-faint disabled:cursor-not-allowed"
          />
          <div className="flex items-center gap-2 px-1.5 pb-0.5">
            <div role="radiogroup" aria-label="Refinement scope" className="flex items-center gap-1">
              <button type="button" role="radio" aria-checked={scope === "screen"} disabled={!selected} onClick={() => setScope("screen")} className={cx("h-7 max-w-[190px] truncate rounded-md px-2.5 text-[12px] transition-colors disabled:opacity-40", scope === "screen" && selected ? "bg-raised text-fg ring-1 ring-line" : "text-muted hover:text-fg")}>
                {selected ? `Screen: ${selected.name}` : "Select a screen"}
              </button>
              <button type="button" role="radio" aria-checked={scope === "project" || !selected} onClick={() => setScope("project")} className={cx("h-7 rounded-md px-2.5 text-[12px] transition-colors", scope === "project" || !selected ? "bg-raised text-fg ring-1 ring-line" : "text-muted hover:text-fg")}>
                Whole project
              </button>
            </div>
            <span className="ml-auto min-w-0 truncate text-[12px] text-bad" role="alert">{error}</span>
            <button type="submit" disabled={!generated || busy || !value.trim()} aria-label="Send refinement" className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-flare text-on-flare transition-[filter,opacity] hover:brightness-110 disabled:opacity-30">
              <ArrowUp size={16} strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
