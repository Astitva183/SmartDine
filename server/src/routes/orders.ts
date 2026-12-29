import { Router, type Request, type Response } from 'express';
import { FeedbackSchema, LoyaltyOptInSchema, type LoyaltyStatus } from '@smartdine/shared';
import type { DinerRepository } from '../db/dinerRepository.js';
import type { DinerTicket } from '../diner/billing.js';
import { computeBill, toOrderView } from '../diner/billing.js';
import { isUuid } from '../utils.js';
import { byIdMap, loadDinerMenu, requireRepo, sendError, staffOnly, type DinerDeps } from './dinerShared.js';

/** Indian 10-digit mobiles become +91; anything else must already be E.164. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  return null;
}

export const maskPhone = (p: string) => `${p.slice(0, 3)}••••••${p.slice(-4)}`;

export function createOrdersRouter(deps: DinerDeps): Router {
  const router = Router();

  /**
   * A diner may see an order only from the table session that placed it (or joined it):
   * pass ?session_id= (or session_id in the body).
   */
  async function orderFor(req: Request, res: Response, repo: DinerRepository): Promise<{ ticket: DinerTicket; session: NonNullable<Awaited<ReturnType<DinerRepository['getSession']>>> } | null> {
    const ticketId = String(req.params.ticketId);
    const sessionId = String(req.query.session_id ?? req.body?.session_id ?? '');
    if (!isUuid(ticketId) || !isUuid(sessionId)) {
      res.status(400).json({ error: 'Order ID and session_id are required.' });
      return null;
    }
    const [ticket, session] = await Promise.all([repo.getTicket(ticketId), repo.getSession(sessionId)]);
    if (!ticket || !session || (session.ticket_id !== ticket.id && ticket.session_id !== session.id)) {
      res.status(404).json({ error: 'Order not found for this table.', code: 'ORDER_NOT_FOUND' });
      return null;
    }
    return { ticket, session };
  }

  router.get('/:ticketId', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const hit = await orderFor(req, res, repo);
      if (!hit) return;
      const menu = await loadDinerMenu(deps);
      res.json({ order: toOrderView(hit.ticket, byIdMap(menu), await repo.hasFeedback(hit.ticket.id)) });
    } catch (err) {
      sendError(res, err, 'Failed to load order');
    }
  });

  router.get('/:ticketId/bill', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const hit = await orderFor(req, res, repo);
      if (!hit) return;
      const menu = await loadDinerMenu(deps);
      res.json({ bill: computeBill(hit.ticket, byIdMap(menu), deps.restaurant) });
    } catch (err) {
      sendError(res, err, 'Failed to build bill');
    }
  });

  router.post('/:ticketId/feedback', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = FeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Rating 1 to 5 is required.', details: parsed.error.flatten() });
      return;
    }
    try {
      const hit = await orderFor(req, res, repo);
      if (!hit) return;
      const feedback = await repo.addFeedback({
        ticket_id: hit.ticket.id,
        session_id: hit.session.id,
        rating: parsed.data.rating,
        comment: parsed.data.comment.trim(),
        language: hit.session.language ?? 'en',
      });
      res.status(201).json({ feedback });
    } catch (err) {
      sendError(res, err, 'Failed to save feedback');
    }
  });

  // Voluntary WhatsApp loyalty: consent is required, and the number is shown back masked
  router.post('/:ticketId/loyalty', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = LoyaltyOptInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A phone number and WhatsApp consent are required.', details: parsed.error.flatten() });
      return;
    }
    const phone = normalisePhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid mobile number.', code: 'INVALID_PHONE' });
      return;
    }
    try {
      const hit = await orderFor(req, res, repo);
      if (!hit) return;
      const menu = await loadDinerMenu(deps);
      const { member, pointsThisOrder } = await repo.optInLoyalty({ phone, name: parsed.data.name, ticket: hit.ticket, menuById: byIdMap(menu), restaurant: deps.restaurant });
      const status: LoyaltyStatus = {
        phone_masked: maskPhone(phone),
        whatsapp_opt_in: member.whatsapp_opt_in,
        points: member.points,
        visits: member.visits,
        points_this_order: pointsThisOrder,
      };
      res.status(201).json({ loyalty: status });
    } catch (err) {
      sendError(res, err, 'Failed to join loyalty');
    }
  });

  // Staff: the food reached the table
  router.post('/:ticketId/served', staffOnly(deps.env), async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    if (!isUuid(req.params.ticketId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    try {
      const ticket = await repo.markServed(req.params.ticketId);
      const menu = await loadDinerMenu(deps);
      res.json({ order: toOrderView(ticket, byIdMap(menu), await repo.hasFeedback(ticket.id)) });
    } catch (err) {
      sendError(res, err, 'Failed to mark served');
    }
  });

  return router;
}
