import { Router } from 'express';
import { ServiceRequestUpdateSchema, type ServiceRequest } from '@smartdine/shared';
import { isUuid } from '../utils.js';
import { byIdMap, loadDinerMenu, requireRepo, sendError, staffOnly, type DinerDeps } from './dinerShared.js';

/**
 * The restaurant side of diner ordering: table QR codes, calls from tables,
 * and insights. Protected by STAFF_API_KEY when it is set.
 */
export function createStaffRouter(deps: DinerDeps): Router {
  const router = Router();
  router.use(staffOnly(deps.env));

  // The link each table's QR code should open
  router.get('/tables', async (_req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const base = deps.env.publicAppUrl.replace(/\/$/, '');
      const tables = await repo.listTables();
      res.json({
        tables: tables.map((t) => ({
          table_number: t.table_number,
          label: t.label,
          active: t.active,
          qr_url: `${base}/table/${t.table_number}?t=${t.qr_token}`,
        })),
      });
    } catch (err) {
      sendError(res, err, 'Failed to list tables');
    }
  });

  router.get('/service-requests', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const allowed: ServiceRequest['status'][] = ['open', 'acknowledged', 'done'];
    const wanted = String(req.query.status ?? 'open,acknowledged')
      .split(',')
      .filter((s): s is ServiceRequest['status'] => (allowed as string[]).includes(s));
    try {
      res.json({ requests: await repo.listServiceRequests(wanted.length ? wanted : ['open', 'acknowledged']) });
    } catch (err) {
      sendError(res, err, 'Failed to list service requests');
    }
  });

  router.patch('/service-requests/:id', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }
    const parsed = ServiceRequestUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status must be acknowledged or done.' });
      return;
    }
    try {
      res.json({ request: await repo.updateServiceRequest(req.params.id, parsed.data.status) });
    } catch (err) {
      sendError(res, err, 'Failed to update service request');
    }
  });

  router.get('/insights', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
    try {
      const menu = await loadDinerMenu(deps);
      res.json({ insights: await repo.insights(days, byIdMap(menu), deps.restaurant) });
    } catch (err) {
      sendError(res, err, 'Failed to build insights');
    }
  });

  return router;
}
