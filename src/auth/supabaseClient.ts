import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from '@/sync/config';

let sharedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const env = getSupabaseEnv();
  if (!env) return null;
  if (sharedClient) return sharedClient;

  sharedClient = createClient(env.url, env.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return sharedClient;
}

export function resetSupabaseClientForTests(): void {
  sharedClient = null;
}
