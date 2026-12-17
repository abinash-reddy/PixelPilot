import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LocalStudioLoader } from "@/components/studio/LocalStudioLoader";
import { Studio } from "@/components/studio/Studio";
import { uuidSchema } from "@/lib/api";
import { getLocalRepo } from "@/lib/repo/local";
import { SupabaseRepo } from "@/lib/repo/supabase";
import { getSessionUser } from "@/lib/supabase/server";
import type { ProjectBundle } from "@/lib/types";

export const metadata: Metadata = { title: "Studio" };
export const dynamic = "force-dynamic";

export default async function StudioPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const { supabase, user } = await getSessionUser();
  if (supabase && !user) redirect(`/login?next=${encodeURIComponent(`/studio/${projectId}`)}`);

  const repo = supabase && user ? new SupabaseRepo(supabase, user.id) : getLocalRepo();
  // RLS makes another user's project indistinguishable from a missing one.
  const project = await repo.getProject(projectId);
  if (!project) {
    if (!supabase) return <LocalStudioLoader projectId={projectId} />;
    notFound();
  }

  const [prompts, uxPlan, designSystem, screens, assets, runs] = await Promise.all([
    repo.listPrompts(projectId), repo.getUxPlan(projectId), repo.getDesignSystem(projectId), repo.listScreens(projectId), repo.listAssets(projectId), repo.listRuns(projectId, 15),
  ]);
  const bundle: ProjectBundle = { project, prompts, uxPlan, designSystem, screens, assets, runs };
  return <Studio initial={bundle} localMode={!supabase} />;
}
