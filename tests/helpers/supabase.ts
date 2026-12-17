import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Reads .env.local without overriding variables that are already set (CI passes them directly). */
export function loadEnv(): void {
  try {
    const text = readFileSync(path.resolve(import.meta.dirname, "../../.env.local"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2];
    }
  } catch {
    /* no .env.local: rely on the environment */
  }
}

loadEnv();

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const PASSWORD = "integration-Test-1!";

export const anonClient = (): SupabaseClient =>
  createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export const uniqueEmail = (tag: string) => `pp-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

/** Signs up a brand-new user through the public auth API — the same path the app uses. */
export async function createUser(tag: string): Promise<TestUser> {
  const client = anonClient();
  const email = uniqueEmail(tag);
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD });
  if (error || !data.user || !data.session) {
    throw new Error(`Could not sign up a test user (${error?.message ?? "no session — is email confirmation enabled?"})`);
  }
  return { id: data.user.id, email, client };
}
