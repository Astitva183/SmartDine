import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MenuItem } from '@smartdine/shared';
import { hasSupabaseServerConfig, loadEnv, REPO_ROOT } from '../env.js';
import { createSupabaseAdminClient } from './supabase.js';

let cachedSeedMenu: MenuItem[] | null = null;

export function loadCanonicalSeedMenu(): MenuItem[] {
  if (cachedSeedMenu) return cachedSeedMenu;
  const seedPath = path.join(REPO_ROOT, 'data', 'seed_menu.json');
  const raw = fs.readFileSync(seedPath, 'utf-8');
  cachedSeedMenu = JSON.parse(raw) as MenuItem[];
  return cachedSeedMenu;
}

/**
 * Idempotently seeds menu_items in Supabase from the canonical data/seed_menu.json.
 * When forceUpsert is false (e.g. server startup), skips if menu_items already has rows
 * so runtime availability changes are preserved.
 */
export async function seedMenuItems(
  supabase: SupabaseClient,
  options: { forceUpsert?: boolean } = {}
): Promise<number> {
  const { forceUpsert = false } = options;

  const { count, error: countError } = await supabase
    .from('menu_items')
    .select('id', { count: 'exact', head: true });

  if (countError) {
    throw new Error(`Failed to query menu_items before seeding: ${countError.message}`);
  }

  if (!forceUpsert && (count ?? 0) > 0) {
    return count ?? 0;
  }

  const items = loadCanonicalSeedMenu();

  const { error: upsertError } = await supabase
    .from('menu_items')
    .upsert(items, { onConflict: 'id' });

  if (upsertError) {
    throw new Error(`Failed to seed menu_items into Supabase: ${upsertError.message}`);
  }

  return items.length;
}

// Allow running directly via `npm run seed`
const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  const env = loadEnv();
  if (!hasSupabaseServerConfig(env)) {
    console.error(
      '[SmartDine Seed] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.\n' +
        'Fill in your Supabase project credentials in .env and ensure supabase/migrations/001_initial_schema.sql has been applied.'
    );
    process.exit(1);
  }

  const supabase = createSupabaseAdminClient(env);
  seedMenuItems(supabase, { forceUpsert: true })
    .then((count) => {
      console.log(`Seeded ${count} menu_items from data/seed_menu.json into Supabase PostgreSQL.`);
    })
    .catch((err) => {
      console.error('[SmartDine Seed] Error:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
