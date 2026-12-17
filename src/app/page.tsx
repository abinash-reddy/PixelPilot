import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { PipelineDemo } from "@/components/landing/PipelineDemo";
import { PromptLauncher, UsePromptButton } from "@/components/landing/PromptLauncher";
import { FontLinks, ScreenPreview } from "@/components/renderer/ScreenPreview";
import { EXAMPLES } from "@/lib/examples";
import { getSessionUser } from "@/lib/supabase/server";

const STAGES = [
  ["Requirement analyzer", "Reads the prompt and extracts the product, audience, goals, features and every screen you asked for."],
  ["UX planner", "Writes personas and journeys, then commits to an information architecture, navigation model and sitemap."],
  ["Design system", "Chooses colour, type, spacing, radii and component styles for this product — and checks contrast."],
  ["Wireframes", "Lays out each screen as structured component specs. You can review the grey-box version at any time."],
  ["High-fidelity UI", "Applies the system, writes real content and renders every screen with real, inspectable components."],
  ["Design critic", "Reviews the set for consistency, gaps, readability, accessibility and navigation. One click applies a fix."],
];

const CAPABILITIES = [
  ["Rendered, not painted", "Screens are built from a registry of real components. Text stays text, buttons stay buttons — nothing is a flattened image."],
  ["One system, every screen", "Change a colour, a typeface or the corner radius once and the whole project follows."],
  ["Refine in plain language", "“Make checkout feel calmer.” Only the screens that need to change are touched; the rest stay exactly as they were."],
  ["Edit by hand", "Select any component to rewrite copy, switch variants or remove it. Undo and redo work as you expect."],
  ["Every version kept", "Each generation, refinement and edit is recorded. Compare any two side by side and restore in a click."],
  ["Exports that open", "PNG per screen, a zip of the whole project, token JSON, CSS variables, a Markdown spec and a PDF brief."],
];

export default async function LandingPage() {
  const { user } = await getSessionUser();
  const primaryHref = user ? "/projects" : "/login";

  return (
    <div className="relative overflow-x-clip">
      <FontLinks tokens={EXAMPLES.map((example) => example.tokens)} />

      <header className="sticky top-0 z-40 border-b border-line-soft bg-ink/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-8 px-5 sm:px-8">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-muted md:flex">
            <a href="#how" className="transition-colors hover:text-fg">How it works</a>
            <a href="#examples" className="transition-colors hover:text-fg">Examples</a>
            <a href="#capabilities" className="transition-colors hover:text-fg">Capabilities</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {!user && (
              <Link href="/login" className="hidden h-9 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:text-fg sm:inline-flex">
                Sign in
              </Link>
            )}
            <Link href={primaryHref} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-fg px-3.5 text-sm font-medium text-ink transition-opacity hover:opacity-90">
              {user ? "Open studio" : "Get started"} <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ── Hero ─────────────────────────────────────────────────────────── */}
        <section className="relative">
          <div className="dot-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(70%_60%_at_50%_0%,#000_30%,transparent_75%)]" aria-hidden />
          <div className="relative mx-auto max-w-[1240px] px-5 pb-20 pt-16 sm:px-8 sm:pt-24">
            <p className="label-mono animate-rise flex items-center gap-3">
              <span className="h-px w-8 bg-flare" /> Prompt-to-UI design agent
            </p>
            <h1 className="animate-rise mt-6 max-w-[16ch] font-display text-[clamp(3rem,8.2vw,7rem)] leading-[0.94] tracking-[-0.02em] [animation-delay:60ms]">
              Describe the product. <em className="text-flare">See</em> every screen.
            </h1>
            <p className="animate-rise mt-7 max-w-[56ch] text-lg leading-relaxed text-muted [animation-delay:120ms]">
              PixelPilot turns one prompt into a planned, coordinated set of app screens — requirements, UX plan, design
              system, wireframes and high-fidelity UI — rendered with real components on a canvas you can edit.
            </p>
            <div className="animate-rise mt-10 max-w-[860px] [animation-delay:180ms]">
              <PromptLauncher />
            </div>
          </div>
        </section>

        {/* ── Demo ─────────────────────────────────────────────────────────── */}
        <section id="how" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 pb-24 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="label-mono">01 / How it works</p>
              <h2 className="mt-3 max-w-[18ch] font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] tracking-[-0.01em]">Six stages, each with a job you can inspect.</h2>
            </div>
            <p className="max-w-[40ch] text-[15px] leading-relaxed text-muted">
              No black box. Every stage has a defined input and a validated output, and you can watch them hand off to each other.
            </p>
          </div>
          <PipelineDemo />
          <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {STAGES.map(([title, body], index) => (
              <li key={title} className="border-t border-line pt-4">
                <div className="font-mono text-[11px] tracking-[0.14em] text-flare">{String(index + 1).padStart(2, "0")}</div>
                <h3 className="mt-2 text-[17px] font-medium tracking-[-0.01em]">{title}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Examples ─────────────────────────────────────────────────────── */}
        <section id="examples" className="scroll-mt-20 border-y border-line-soft bg-panel/40">
          <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8">
            <p className="label-mono">02 / Example projects</p>
            <h2 className="mt-3 max-w-[20ch] font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] tracking-[-0.01em]">Three prompts. Three different products.</h2>
            <div className="mt-12 space-y-16">
              {EXAMPLES.map((example, index) => {
                const mobile = example.requirements.platform === "mobile";
                return (
                  <article key={example.id} className="grid items-start gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
                    <div className="lg:sticky lg:top-24">
                      <div className="font-mono text-[11px] tracking-[0.14em] text-faint">
                        {String(index + 1).padStart(2, "0")} — {example.requirements.platform}
                      </div>
                      <h3 className="mt-2 font-display text-[2rem] leading-none">{example.requirements.projectName}</h3>
                      <p className="mt-1 text-sm text-muted">{example.requirements.appType}</p>
                      <blockquote className="mt-5 border-l border-flare pl-4 text-[14.5px] leading-relaxed text-fg/90">“{example.prompt}”</blockquote>
                      <div className="mt-5 flex items-center gap-1.5" aria-label="Colour palette">
                        {Object.entries(example.tokens.colors).slice(0, 7).map(([name, color]) => (
                          <span key={name} title={`${name} ${color}`} className="h-5 w-5 rounded-full ring-1 ring-white/10" style={{ background: color }} />
                        ))}
                        <span className="ml-2 font-mono text-[11px] text-faint">
                          {example.tokens.typography.headingFont} / {example.tokens.typography.bodyFont}
                        </span>
                      </div>
                      <UsePromptButton prompt={example.prompt} className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-fg underline decoration-line underline-offset-4 transition-colors hover:decoration-flare">
                        Use this prompt <ArrowUpRight size={15} aria-hidden />
                      </UsePromptButton>
                    </div>
                    <div className={`grid gap-5 ${mobile ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-2"}`}>
                      {example.screens.map((screen, screenIndex) => (
                        <figure key={screen.slug} className={!mobile && screenIndex === 0 ? "sm:col-span-2" : ""}>
                          <div className={`artboard overflow-hidden ${mobile ? "rounded-[20px]" : "rounded-lg"}`}>
                            <ScreenPreview spec={screen} tokens={example.tokens} />
                          </div>
                          <figcaption className="mt-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">{screen.name}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── Capabilities ─────────────────────────────────────────────────── */}
        <section id="capabilities" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 py-24 sm:px-8">
          <p className="label-mono">03 / Capabilities</p>
          <h2 className="mt-3 max-w-[22ch] font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] tracking-[-0.01em]">A design studio, not a slideshow of screenshots.</h2>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map(([title, body]) => (
              <div key={title} className="group bg-ink p-7 transition-colors duration-300 hover:bg-panel">
                <span className="block h-1.5 w-1.5 bg-faint transition-colors duration-300 group-hover:bg-flare" aria-hidden />
                <h3 className="mt-5 text-[17px] font-medium tracking-[-0.01em]">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── CTA ──────────────────────────────────────────────────────────── */}
        <section className="mx-auto max-w-[1240px] px-5 pb-24 sm:px-8">
          <div className="crop-marks flex flex-wrap items-end justify-between gap-8 rounded-2xl border border-line bg-panel p-8 sm:p-12">
            <h2 className="max-w-[14ch] font-display text-[clamp(2.2rem,5vw,4rem)] leading-[0.98] tracking-[-0.015em]">
              Your next product, <em className="text-flare">on the canvas</em> in minutes.
            </h2>
            <div className="flex flex-col items-start gap-3">
              <Link href={primaryHref} className="inline-flex h-12 items-center gap-2 rounded-xl bg-flare px-6 text-[15px] font-semibold text-on-flare transition-[transform,filter] hover:brightness-110 active:scale-[0.98]">
                {user ? "Open your projects" : "Start designing"} <ArrowUpRight size={17} aria-hidden />
              </Link>
              <span className="font-mono text-[11px] text-faint">Your projects stay private to your account</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line-soft">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-faint sm:px-8">
          <Logo />
          <p>Generation by Google Gemini · Data and auth by Supabase</p>
        </div>
      </footer>
    </div>
  );
}
