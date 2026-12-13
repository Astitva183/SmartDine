import { Router } from 'express';
import { ToggleMenuAvailabilityPayloadSchema } from '@smartdine/shared';
import { HttpError, type MenuRepository } from '../db/repository.js';
import { toDinerMenuItem } from '../diner/menuDetails.js';

export function createMenuRouter(getRepo: () => MenuRepository | null): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    try {
      // Each dish with its description, ingredients, spice and diet, for the diner menu
      const items = (await repo.listMenuItems()).map(toDinerMenuItem);
      res.json({ items });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load menu from Supabase',
      });
    }
  });

  router.patch('/:id/availability', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    const parsed = ToggleMenuAvailabilityPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid availability payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const item = await repo.setMenuItemAvailability(req.params.id, parsed.data.available);
      res.json({ item });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update menu availability',
      });
    }
  });

  return router;
}
