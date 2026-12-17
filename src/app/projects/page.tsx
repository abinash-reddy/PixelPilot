import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { SupabaseRepo } from "@/lib/repo/supabase";
import { getSessionUser } from "@/lib/supabase/server";
import type { ProjectSummary } from "@/lib/types";
import { ProjectsClient } from "./ProjectsClient";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ prompt?: string }> }) {
  const { supabase, user } = await getSessionUser();
  const { prompt } = await searchParams;

  if (!supabase) {
    return (
      <main id="main" className="grid min-h-dvh place-items-center px-6">
        <div role="alert" className="max-w-md rounded-xl border border-warn/40 bg-warn/10 p-6 text-sm leading-relaxed">
          <p className="font-medium">Supabase is not configured.</p>
          <p className="mt-1 text-muted">Add the Supabase URL and publishable key to <code className="font-mono text-fg">.env.local</code> and restart. See the README for setup steps.</p>
        </div>
      </main>
    );
  }
  if (!user) redirect(`/login?next=${encodeURIComponent(prompt ? `/projects?prompt=${encodeURIComponent(prompt)}` : "/projects")}`);

  let projects: ProjectSummary[] = [];
  let loadError: string | null = null;
  try {
    projects = await new SupabaseRepo(supabase, user.id).listProjects();
  } catch (error) {
    console.error(error);
    loadError = "Your projects could not be loaded. Check that the database migrations have been applied.";
  }

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line-soft">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <Logo href="/projects" />
          <div className="flex items-center gap-4">
            <span className="hidden font-mono text-[11px] text-faint sm:block">{user.email}</span>
            <form action="/auth/signout" method="post">
              <button className="h-9 rounded-lg border border-line px-3 text-sm text-muted transition-colors hover:border-faint hover:text-fg">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1240px] px-5 pb-24 pt-12 sm:px-8">
        <ProjectsClient initialProjects={projects} initialPrompt={typeof prompt === "string" ? prompt.slice(0, 2000) : ""} loadError={loadError} />
      </main>
    </div>
  );
}
