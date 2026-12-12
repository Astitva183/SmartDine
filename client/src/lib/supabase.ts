import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function hasSupabaseClientConfig(): boolean {
  return Boolean(supabaseUrl?.trim() && supabaseAnonKey?.trim());
}

let cachedClient: SupabaseClient | null = null;

/**
 * Browser-safe Supabase client using the publishable anon key only.
 * Used for RLS-protected reads and Supabase Realtime subscriptions.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!hasSupabaseClientConfig()) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl!, supabaseAnonKey!);
  }

  return cachedClient;
}
