"use client";

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export function IconButton({ label, active, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        "grid h-8 w-8 flex-none place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted",
        active && "bg-hover text-fg",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label, size = "md" }: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-ink p-0.5 ring-1 ring-line">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={cx(
            "inline-flex items-center justify-center gap-1.5 rounded-md text-[12.5px] transition-colors",
            size === "sm" ? "h-6 px-2" : "h-7 px-2.5",
            option.value === value ? "bg-raised text-fg shadow-[0_0_0_1px_var(--color-line)]" : "text-muted hover:text-fg",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PanelTabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (value: T) => void; tabs: { value: T; label: string; badge?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex h-11 flex-none items-stretch gap-4 border-b border-line px-4">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={cx(
            "relative -mb-px flex items-center gap-1.5 border-b text-[12.5px] transition-colors",
            tab.value === value ? "border-fg text-fg" : "border-transparent text-muted hover:text-fg",
          )}
        >
          {tab.label}
          {tab.badge ? <span className="rounded-full bg-raised px-1.5 font-mono text-[10px] text-muted">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("border-b border-line-soft px-4 py-4", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="label-mono">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const inputClass =
  "w-full rounded-md border border-line bg-ink px-2.5 text-[13px] text-fg outline-none transition-colors placeholder:text-faint hover:border-faint/60 focus:border-sky/70";

export function TextField({ label, value, onChange, multiline, placeholder, mono }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  mono?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[11.5px] text-muted">{label}</label>
      {multiline ? (
        <textarea id={id} value={value} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} className={cx(inputClass, "resize-y py-2 leading-snug")} />
      ) : (
        <input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={cx(inputClass, "h-8", mono && "font-mono text-[12px]")} />
      )}
    </div>
  );
}

export function SelectField<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: readonly (T | { value: T; label: string })[] }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[11.5px] text-muted">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className={cx(inputClass, "h-8 appearance-none bg-[length:10px] bg-[right_10px_center] bg-no-repeat pr-7")} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%239195a1' stroke-width='1.4'/%3E%3C/svg%3E\")" }}>
        {options.map((option) => {
          const o = typeof option === "string" ? { value: option, label: option } : option;
          return <option key={o.value} value={o.value}>{o.label}</option>;
        })}
      </select>
    </div>
  );
}

export function RangeField({ label, value, onChange, min, max, step = 1, suffix = "" }: { label: string; value: number; onChange: (value: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-[11.5px] text-muted">{label}</label>
        <output htmlFor={id} className="font-mono text-[11px] text-fg">{Number(value.toFixed(2))}{suffix}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-1 w-full cursor-pointer appearance-none rounded-full bg-line accent-[var(--color-flare)]" />
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-3 text-left text-[12.5px] text-muted hover:text-fg">
      {label}
      <span className={cx("relative h-[18px] w-8 flex-none rounded-full transition-colors", checked ? "bg-flare" : "bg-line")}>
        <span className={cx("absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-[left]", checked ? "left-4" : "left-0.5")} />
      </span>
    </button>
  );
}

export function SmallButton({ tone = "default", className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "default" | "primary" | "danger" }) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors disabled:opacity-40",
        tone === "primary" && "bg-flare text-on-flare hover:brightness-110",
        tone === "default" && "border border-line text-muted hover:border-faint hover:text-fg",
        tone === "danger" && "border border-bad/30 text-bad hover:bg-bad/10",
        className,
      )}
      {...rest}
    />
  );
}

/** Click-outside / Escape dismissible popover anchored to its trigger. */
export function Popover({ trigger, children, align = "right", label }: { trigger: (props: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      {trigger({ open, toggle: () => setOpen((value) => !value) })}
      {open && (
        <div role="menu" aria-label={label} className={cx("absolute top-full z-50 mt-2 min-w-[240px] animate-fade rounded-xl border border-line bg-raised p-1.5 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)]", align === "right" ? "right-0" : "left-0")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function EmptyHint({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-[13px] text-fg">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-[28ch] text-[12.5px] leading-relaxed text-faint">{children}</p>}
    </div>
  );
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
