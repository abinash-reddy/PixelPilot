"use client";

import { createBrowserClient } from "@supabase/ssr";

export const supabaseBrowserConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
);

let client: ReturnType<typeof createBrowserClient> | null = null;

/** Browser client — used only for authentication. All data access goes through the server API. */
export function getSupabaseBrowserClient() {
  if (!supabaseBrowserConfigured) return null;
  client ??= createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) as string,
  );
  return client;
}
