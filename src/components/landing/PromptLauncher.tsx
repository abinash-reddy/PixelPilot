"use client";

import { ArrowUpRight, CornerDownLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { promptInputSchema } from "@/lib/schemas/design";

export const PROMPT_EVENT = "pixelpilot:prompt";

const SUGGESTIONS = [
  { label: "Food delivery app", prompt: "Create a modern food delivery application with onboarding, login, restaurant discovery, menu, cart, checkout, order tracking and profile screens." },
  { label: "Furniture store", prompt: "Design an e-commerce website for a sustainable furniture brand with a home page, product listing, product detail, cart and checkout." },
  { label: "SaaS analytics", prompt: "Build a SaaS analytics dashboard for subscription businesses with an overview, customers table, revenue reports and settings." },
  { label: "Meditation app", prompt: "A calm meditation and sleep mobile app with onboarding, a daily session home, a session player, a library and progress stats." },
];

/** The large prompt input. Hands the prompt to /projects, which requires sign-in and starts generation. */
export function PromptLauncher({ autoFocus }: { autoFocus?: boolean }) {
  const router = useRouter();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      setValue((event as CustomEvent<string>).detail);
      setError(null);
      field.current?.focus();
      field.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener(PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(PROMPT_EVENT, onPrompt);
  }, []);

  const submit = () => {
    const parsed = promptInputSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      field.current?.focus();
      return;
    }
    setPending(true);
    router.push(`/projects?prompt=${encodeURIComponent(parsed.data)}`);
  };

  return (
    <div className="w-full">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="crop-marks group rounded-2xl border border-line bg-panel/80 p-2 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] backdrop-blur transition-colors focus-within:border-faint"
      >
        <label htmlFor={id} className="label-mono block px-4 pt-3">
          Describe the product you want designed
        </label>
        <textarea
          id={id}
          ref={field}
          value={value}
          autoFocus={autoFocus}
          rows={3}
          maxLength={2000}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
          placeholder="A modern food delivery app with onboarding, restaurant discovery, menu, cart, checkout and live order tracking…"
          className="block w-full resize-none bg-transparent px-4 pb-2 pt-2 text-[17px] leading-relaxed text-fg outline-none placeholder:text-faint"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pb-1 pt-1">
          <p id={`${id}-hint`} className="hidden items-center gap-1.5 pl-2 font-mono text-[11px] text-faint sm:flex">
            <kbd className="rounded border border-line px-1.5 py-0.5">Ctrl</kbd>
            <CornerDownLeft size={12} aria-hidden /> to generate
          </p>
          <button
            type="submit"
            disabled={pending}
            className="ml-auto inline-flex h-11 items-center gap-2 rounded-xl bg-flare px-5 text-[15px] font-semibold text-on-flare transition-[transform,filter] duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            {pending ? "Opening studio…" : "Generate design"}
            <ArrowUpRight size={17} aria-hidden />
          </button>
        </div>
      </form>
      <p id={`${id}-error`} role="alert" className="mt-2 min-h-5 pl-1 text-sm text-bad">
        {error}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <span className="label-mono mr-1">Try</span>
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion.label}
            type="button"
            onClick={() => {
              setValue(suggestion.prompt);
              setError(null);
              field.current?.focus();
            }}
            className="rounded-full border border-line px-3 py-1.5 text-[13px] text-muted transition-colors hover:border-faint hover:text-fg"
          >
            {suggestion.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Button used by the example cards to load a prompt into the launcher. */
export function UsePromptButton({ prompt, children, className }: { prompt: string; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(PROMPT_EVENT, { detail: prompt }))}>
      {children}
    </button>
  );
}
