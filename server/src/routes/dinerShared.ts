import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DinerMenuItem, MenuItem, SessionView, TableSession } from '@smartdine/shared';
import type { DinerRepository } from '../db/dinerRepository.js';
import { HttpError, type MenuRepository } from '../db/repository.js';
import { loadCanonicalSeedMenu } from '../db/seed.js';
import type { ServerEnv } from '../env.js';
import { toOrderView } from '../diner/billing.js';
import { summariseCart } from '../diner/cart.js';
import { toDinerMenuItem } from '../diner/menuDetails.js';
import { withTimeout } from '../utils.js';

export interface DinerDeps {
  env: ServerEnv;
  restaurant: string;
  getMenuRepo: () => MenuRepository | null;
  getDinerRepo: () => DinerRepository | null;
}

export async function loadDinerMenu(deps: DinerDeps): Promise<DinerMenuItem[]> {
  const repo = deps.getMenuRepo();
  let menu: MenuItem[];
  try {
    menu = repo ? await withTimeout(repo.listMenuItems(), 2000, 'Menu fetch timeout') : loadCanonicalSeedMenu();
  } catch {
    menu = loadCanonicalSeedMenu();
  }
  return menu.map(toDinerMenuItem);
}

export const byIdMap = <T extends { id: string }>(items: T[]) => new Map(items.map((m) => [m.id, m]));

export function sendError(res: Response, err: unknown, fallback: string) {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    return;
  }
  console.error(`[SmartDine] ${fallback}:`, err instanceof Error ? err.message : err);
  res.status(500).json({ error: fallback });
}

/** 503 with a clear message when Supabase is not configured. */
export function requireRepo(deps: DinerDeps, res: Response): DinerRepository | null {
  const repo = deps.getDinerRepo();
  if (!repo) {
    res.status(503).json({ error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.' });
    return null;
  }
  return repo;
}

/** Staff-only routes: when STAFF_API_KEY is set, the x-staff-key header must match it. */
export function staffOnly(env: ServerEnv) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!env.staffApiKey) return next();
    const given = Buffer.from(String(req.header('x-staff-key') ?? ''));
    const want = Buffer.from(env.staffApiKey);
    if (given.length === want.length && timingSafeEqual(given, want)) return next();
    res.status(401).json({ error: 'Staff key required.', code: 'STAFF_ONLY' });
  };
}

export async function buildSessionView(deps: DinerDeps, repo: DinerRepository, session: TableSession, menu?: DinerMenuItem[]): Promise<SessionView> {
  const ticketId = session.ticket_id;
  // Menu, ticket and feedback are independent reads: fetch them together
  const [menuItems, ticket, feedback] = await Promise.all([
    menu ?? loadDinerMenu(deps),
    ticketId ? repo.getTicket(ticketId) : Promise.resolve(null),
    ticketId ? repo.hasFeedback(ticketId) : Promise.resolve(false),
  ]);
  const byId = byIdMap(menuItems);
  const order: SessionView['order'] = ticket ? toOrderView(ticket, byId, feedback) : null;
  return { session, cart: summariseCart(session.cart, byId), order };
}
