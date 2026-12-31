import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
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

/**
 * Writes the dish details from data/menu_details.json into menu_items (description,
 * ingredients, preparation, spice, veg, protein, tags). Leaves price and availability alone.
 * Returns false when migration 002 has not added the columns yet.
 */
export async function syncMenuDetails(supabase: SupabaseClient): Promise<boolean> {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'menu_details.json'), 'utf-8')) as Record<string, Record<string, unknown>>;
  const entries = Object.entries(raw).filter(([id]) => !id.startsWith('_'));
  if (entries.length === 0) return true;

  // Probe the first item so a missing migration short-circuits in one query instead of N
  const [firstId, firstDetails] = entries[0];
  const { error: firstErr } = await supabase.from('menu_items').update(firstDetails).eq('id', firstId);
  if (firstErr) {
    if (/column|schema cache|does not exist/i.test(firstErr.message)) return false;
    throw new Error(`Failed to sync details for ${firstId}: ${firstErr.message}`);
  }

  await Promise.all(
    entries.slice(1).map(async ([id, details]) => {
      const { error } = await supabase.from('menu_items').update(details).eq('id', id);
      if (error) {
        throw new Error(`Failed to sync details for ${id}: ${error.message}`);
      }
    })
  );
  return true;
}

/**
 * Makes sure dining tables 1..SMARTDINE_CONFIG.tableCount exist. Only missing tables are
 * added, so existing tables keep their printed QR tokens. Returns false when migration 002
 * has not created dining_tables yet.
 */
export async function seedDiningTables(supabase: SupabaseClient): Promise<boolean> {
  const rows = Array.from({ length: SMARTDINE_CONFIG.tableCount }, (_, i) => ({
    table_number: i + 1,
    label: `Table ${i + 1}`,
  }));
  const { error } = await supabase
    .from('dining_tables')
    .upsert(rows, { onConflict: 'table_number', ignoreDuplicates: true });
  if (error) {
    if (/relation|schema cache|does not exist/i.test(error.message)) return false;
    throw new Error(`Failed to seed dining_tables: ${error.message}`);
  }
  return true;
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
    .then(async (count) => {
      console.log(`Seeded ${count} menu_items from data/seed_menu.json into Supabase PostgreSQL.`);
      const synced = await syncMenuDetails(supabase);
      console.log(synced ? 'Synced dish details from data/menu_details.json.' : 'Dish details not synced: run migration 002 first.');
      const tables = await seedDiningTables(supabase);
      console.log(tables ? `Dining tables 1-${SMARTDINE_CONFIG.tableCount} are set up.` : 'Dining tables not set up: run migration 002 first.');
    })
    .catch((err) => {
      console.error('[SmartDine Seed] Error:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
