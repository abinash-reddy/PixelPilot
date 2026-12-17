"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { getSupabaseBrowserClient, supabaseBrowserConfigured } from "@/lib/supabase/client";

const credentials = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters."),
});

function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return "That email and password don’t match an account.";
  if (/already registered|already been registered/i.test(message)) return "An account with this email already exists. Sign in instead.";
  if (/email not confirmed/i.test(message)) return "Confirm your email address first — check your inbox for the link.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  if (/failed to fetch|network/i.test(message)) return "Could not reach the authentication service. Check your connection.";
  return message;
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const nextParam = params.get("next");
  const next = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/projects";
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error") === "link" ? "That sign-in link is invalid or has expired." : null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseBrowserConfigured) router.replace(next);
  }, [next, router]);

  if (!supabaseBrowserConfigured) {
    return (
      <div className="rounded-xl border border-line bg-panel p-5 text-sm leading-relaxed text-fg">
        <p className="font-medium">Opening local workspace…</p>
        <p className="mt-1 text-muted">
          No sign-in is required.{" "}
          <button type="button" onClick={() => router.replace(next)} className="text-sky underline underline-offset-4">
            Continue to projects
          </button>
        </p>
      </div>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const parsed = credentials.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword(parsed.data);
        if (signInError) throw signInError;
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          ...parsed.data,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setNotice("Check your inbox to confirm your email, then sign in.");
          setMode("signin");
          return;
        }
      }
      router.replace(next);
      router.refresh();
    } catch (caught) {
      setError(friendly(caught instanceof Error ? caught.message : "Sign-in failed."));
    } finally {
      setBusy(false);
    }
  };

  const signup = mode === "signup";
  return (
    <>
      <p className="label-mono">{signup ? "Create account" : "Welcome back"}</p>
      <h1 className="mt-3 font-display text-5xl leading-[0.95] tracking-[-0.01em]">{signup ? "Start designing." : "Sign in to the studio."}</h1>
      <form onSubmit={submit} className="mt-9 space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm text-muted">Email</label>
          <input
            id="email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-[15px] outline-none transition-colors placeholder:text-faint focus:border-faint"
            placeholder="you@studio.com"
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm text-muted">Password</label>
          <input
            id="password" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={8}
            value={password} onChange={(e) => setPassword(e.target.value)}
            className="h-11 w-full rounded-lg border border-line bg-panel px-3.5 text-[15px] outline-none transition-colors placeholder:text-faint focus:border-faint"
            placeholder={signup ? "At least 8 characters" : "Your password"}
          />
        </div>
        <div aria-live="polite" className="min-h-5 text-sm">
          {error && <p role="alert" className="text-bad">{error}</p>}
          {notice && <p className="text-ok">{notice}</p>}
        </div>
        <button type="submit" disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-flare text-[15px] font-semibold text-on-flare transition-[filter] hover:brightness-110 disabled:opacity-60">
          {busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden /> : null}
          {signup ? "Create account" : "Sign in"}
          {!busy && <ArrowRight size={16} aria-hidden />}
        </button>
      </form>
      <p className="mt-6 text-sm text-muted">
        {signup ? "Already have an account?" : "New to PixelPilot?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(signup ? "signin" : "signup");
            setError(null);
            setNotice(null);
          }}
          className="font-medium text-fg underline decoration-line underline-offset-4 hover:decoration-flare"
        >
          {signup ? "Sign in" : "Create one"}
        </button>
      </p>
    </>
  );
}
