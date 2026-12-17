import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand/Logo";
import { getSupabaseEnv } from "@/lib/env";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (!getSupabaseEnv().configured) redirect("/projects");
  return (
    <main id="main" className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="m-auto w-full max-w-[380px] py-12">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="font-mono text-[11px] text-faint">Your projects are private to your account.</p>
      </section>
      <aside className="dot-grid relative hidden overflow-hidden border-l border-line bg-panel lg:block" aria-hidden>
        <div className="absolute inset-0 grid place-items-center p-16">
          <div className="max-w-[30ch]">
            <p className="label-mono flex items-center gap-3"><span className="h-px w-8 bg-flare" /> Flight plan</p>
            <ol className="mt-8 space-y-5">
              {["Analyze the prompt", "Plan the experience", "Compose a design system", "Wireframe every screen", "Render high fidelity", "Critique and refine"].map((step, index) => (
                <li key={step} className="flex items-baseline gap-5">
                  <span className="font-mono text-[11px] tracking-[0.14em] text-faint">{String(index + 1).padStart(2, "0")}</span>
                  <span className="font-display text-[2.1rem] leading-none text-fg/90">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </aside>
    </main>
  );
}
