import { Router } from 'express';
import {
  CreateTicketPayloadSchema,
  UpdateTicketItemStatusPayloadSchema,
  UpdateTicketPayloadSchema,
} from '@smartdine/shared';
import { HttpError, type TicketRepository } from '../db/repository.js';

export function createTicketsRouter(getRepo: () => TicketRepository | null): Router {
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
      const tickets = await repo.listActiveTickets();
      res.json({ tickets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list active tickets',
      });
    }
  });

  router.post('/', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    const parsed = CreateTicketPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const ticket = await repo.createTicket(parsed.data);
      res.status(201).json({ ticket });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create ticket',
      });
    }
  });

  router.patch('/:id', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    const parsed = UpdateTicketPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket update payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const ticket = await repo.updateTicket(req.params.id, parsed.data);
      res.json({ ticket });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update ticket',
      });
    }
  });

  router.patch('/:ticketId/items/:itemId', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    const parsed = UpdateTicketItemStatusPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid item status payload', details: parsed.error.flatten() });
      return;
    }

    try {
      const ticket = await repo.updateTicketItemStatus(
        req.params.ticketId,
        req.params.itemId,
        parsed.data
      );
      res.json({ ticket });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update ticket item status',
      });
    }
  });

  router.post('/:ticketId/ready-all', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    try {
      const ticket = await repo.readyAllTicketItems(req.params.ticketId);
      res.json({ ticket });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to mark all ticket items ready',
      });
    }
  });

  router.post('/:ticketId/close', async (req, res) => {
    const repo = getRepo();
    if (!repo) {
      res.status(503).json({
        error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
      });
      return;
    }

    try {
      await repo.closeTicket(req.params.ticketId);
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to close ticket',
      });
    }
  });

  return router;
}
