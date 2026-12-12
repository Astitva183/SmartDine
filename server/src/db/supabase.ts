import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ServerEnv } from '../env.js';

/**
 * Creates a backend-only Supabase client authenticated with the service role key.
 * Never expose SUPABASE_SERVICE_ROLE_KEY to the browser.
 */
export function createSupabaseAdminClient(env: ServerEnv): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env. ' +
        'Add your Supabase project URL and service_role key before connecting.'
    );
  }

  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
