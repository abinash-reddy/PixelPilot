import { NextResponse } from "next/server";
import { getGeminiConfig, getSupabaseEnv } from "@/lib/env";
import { isFixtureMode, isGeminiConfigured } from "@/lib/gemini";

export const dynamic = "force-dynamic";

/** Liveness + configuration check. `?deep=1` also pings Supabase. Never returns secrets. */
export async function GET(request: Request) {
  const gemini = getGeminiConfig();
  const supabase = getSupabaseEnv();
  const deep = new URL(request.url).searchParams.get("deep") === "1";

  let reachable: boolean | null = null;
  if (deep && supabase.configured) {
    try {
      const response = await fetch(`${supabase.url}/auth/v1/health`, { headers: { apikey: supabase.key }, signal: AbortSignal.timeout(4000), cache: "no-store" });
      reachable = response.ok;
    } catch {
      reachable = false;
    }
  }

  const geminiReady = isGeminiConfigured();
  const ok = geminiReady && (!supabase.configured || reachable !== false);
  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      time: new Date().toISOString(),
      ai: {
        configured: geminiReady,
        mode: isFixtureMode() ? "fixture (test replay — no model is being called)" : "live",
        textProvider: gemini.textProvider,
        textModel: gemini.textModel,
        imageProvider: "gemini",
        imageModel: gemini.imageModel,
        imageEnabled: gemini.imageEnabled,
      },
      supabase: { configured: supabase.configured, mode: supabase.configured ? "supabase" : "local-memory", reachable },
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
