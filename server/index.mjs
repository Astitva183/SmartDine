import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  TABLES,
  RESTAURANT_INFO,
  MENU_CATEGORIES,
  SUPPORTED_LANGUAGES,
} from '../shared/menuData.mjs';
import {
  ROOT_DIR,
  ORDER_STATUSES,
  loadEnv,
  normalizeTableId,
  normalizeLanguageCode,
  normalizeDietaryPrefs,
  getSession,
  updateSession,
  resetSession,
  emitStoreEvent,
  subscribeStoreEvents,
  formatSseMessage,
} from './store.mjs';
import {
  getEffectiveMenu,
  searchMenu,
  setDishAvailability,
} from './menuService.mjs';
import {
  viewCart,
  addToCart,
  removeFromCart,
  updateCartQuantity,
  prepareOrderConfirmation,
  placeOrder,
  callWaiter,
  updateOrderStatus,
  listOrders,
  listWaiterCalls,
  acknowledgeWaiterCall,
} from './cartOrderService.mjs';
import { runAssistantTurn } from './aiAgent.mjs';
import { transcribeAudio, synthesizeSpeech } from './voiceService.mjs';
import { getApiKeys, withRequestKeys } from './requestKeys.mjs';

loadEnv();

const __filename = fileURLToPath(import.meta.url);
const CLIENT_DIST_DIR = path.join(ROOT_DIR, 'client', 'dist');

function getRuntimeCapabilities() {
  const keys = getApiKeys();
  const gemini = Boolean(String(keys.gemini).trim());
  const sarvam = Boolean(String(keys.sarvam).trim());
  const aiProvider = gemini ? 'gemini' : sarvam ? 'sarvam' : 'fallback_nlu';
  const voiceProvider = sarvam ? 'sarvam' : gemini ? 'gemini' : 'web_speech';

  return {
    keysConfigured: { gemini, sarvam },
    aiProvider,
    voiceProvider,
    cloudAi: gemini || sarvam,
    cloudVoice: sarvam || gemini,
    cloudStt: sarvam || gemini,
    cloudTts: sarvam || gemini,
  };
}

function errorStatusForCode(code) {
  switch (code) {
    case 'DISH_SOLD_OUT':
      return 409;
    case 'DISH_NOT_FOUND':
    case 'ORDER_NOT_FOUND':
    case 'WAITER_CALL_NOT_FOUND':
    case 'ITEM_NOT_IN_CART':
      return 404;
    default:
      return 400;
  }
}

/**
 * Create and configure the Express application without binding a port.
 */
export function createApp() {
  loadEnv();
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '15mb' }));
  app.use(withRequestKeys);

  // Health & capabilities
  app.get('/api/health', (req, res) => {
    const caps = getRuntimeCapabilities();
    res.json({
      ok: true,
      restaurant: RESTAURANT_INFO,
      keysConfigured: caps.keysConfigured,
      aiProvider: caps.aiProvider,
      voiceProvider: caps.voiceProvider,
    });
  });

  // Initial table bootstrap payload
  app.get('/api/bootstrap', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.query.tableId ?? '1');
      const caps = getRuntimeCapabilities();
      res.json({
        restaurant: RESTAURANT_INFO,
        tables: TABLES,
        categories: MENU_CATEGORIES,
        languages: SUPPORTED_LANGUAGES,
        menu: getEffectiveMenu({ includeUnavailable: true }),
        session: getSession(tableId),
        cart: viewCart({ tableId }),
        orders: listOrders({ tableId }),
        waiterCalls: listWaiterCalls({ tableId }),
        capabilities: caps,
      });
    } catch (err) {
      next(err);
    }
  });

  // Menu endpoint (supports optional filter query params or returns all items)
  app.get('/api/menu', (req, res, next) => {
    try {
      const {
        tableId,
        category,
        diet,
        maxPrice,
        minPrice,
        maxSpice,
        vegan,
        jain,
        jainFriendly,
        noOnionGarlic,
        query,
        availableOnly,
      } = req.query;

      const hasFilters = [
        tableId,
        category,
        diet,
        maxPrice,
        minPrice,
        maxSpice,
        vegan,
        jain,
        jainFriendly,
        noOnionGarlic,
        query,
        availableOnly,
      ].some((v) => v !== undefined);

      if (!hasFilters) {
        res.json({ items: getEffectiveMenu({ includeUnavailable: true }) });
        return;
      }

      const items = searchMenu({
        ...(tableId ? { tableId: normalizeTableId(tableId) } : {}),
        ...(category ? { category } : {}),
        ...(diet ? { diet } : {}),
        ...(maxPrice !== undefined ? { maxPrice: Number(maxPrice) } : {}),
        ...(minPrice !== undefined ? { minPrice: Number(minPrice) } : {}),
        ...(maxSpice !== undefined ? { maxSpice: Number(maxSpice) } : {}),
        ...(vegan !== undefined ? { vegan: vegan === 'true' || vegan === '1' } : {}),
        ...(jain !== undefined || jainFriendly !== undefined
          ? { jainFriendly: jain === 'true' || jainFriendly === 'true' }
          : {}),
        ...(noOnionGarlic !== undefined
          ? { noOnionGarlic: noOnionGarlic === 'true' || noOnionGarlic === '1' }
          : {}),
        ...(query ? { query } : {}),
        availableOnly: availableOnly === undefined ? false : availableOnly === 'true' || availableOnly === '1',
      });

      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  // Session endpoints
  app.get('/api/session/:tableId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      res.json({
        session: getSession(tableId),
        cart: viewCart({ tableId }),
        orders: listOrders({ tableId }),
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/session/:tableId/language', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const language = normalizeLanguageCode(req.body?.language);
      const session = updateSession(tableId, { language });
      res.json({ ok: true, language, session });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/session/:tableId/dietary', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const current = getSession(tableId);
      const incoming = req.body?.dietaryPrefs ?? req.body ?? {};
      const dietaryPrefs = normalizeDietaryPrefs(incoming, current.dietaryPrefs);
      const session = updateSession(tableId, { dietaryPrefs });
      res.json({ ok: true, dietaryPrefs: session.dietaryPrefs, session });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/session/:tableId/reset', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const session = resetSession(tableId);
      const cart = viewCart({ tableId });
      emitStoreEvent('cart_updated', { tableId, cart });
      res.json({
        ok: true,
        session,
        cart,
        orders: listOrders({ tableId }),
      });
    } catch (err) {
      next(err);
    }
  });

  // AI Assistant turn
  app.post('/api/assistant/turn', async (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.body?.tableId ?? req.query?.tableId);
      const rawText = req.body?.text;
      if (typeof rawText !== 'string' || !rawText.trim()) {
        res.status(400).json({
          ok: false,
          code: 'EMPTY_TRANSCRIPT',
          error: 'text must be a non-empty string.',
        });
        return;
      }

      const language = req.body?.language
        ? normalizeLanguageCode(req.body.language)
        : undefined;

      const result = await runAssistantTurn({
        tableId,
        text: rawText,
        language,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Voice STT / TTS endpoints
  app.post('/api/voice/stt', async (req, res, next) => {
    try {
      const result = await transcribeAudio({
        audioBase64: req.body?.audioBase64,
        mimeType: req.body?.mimeType,
        languageHint: req.body?.languageHint,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/voice/tts', async (req, res, next) => {
    try {
      const result = await synthesizeSpeech({
        text: req.body?.text,
        language: req.body?.language,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Cart endpoints
  app.get('/api/cart/:tableId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const cart = viewCart({ tableId });
      res.json({ ok: true, ...cart, cart });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/cart/:tableId/items', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const dishIdOrName = req.body?.dishIdOrName ?? req.body?.dishId;
      const result = addToCart({
        tableId,
        dishIdOrName,
        quantity: req.body?.quantity ?? 1,
        notes: req.body?.notes ?? '',
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/cart/:tableId/items/:dishId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const result = updateCartQuantity({
        tableId,
        dishIdOrName: req.params.dishId,
        quantity: req.body?.quantity,
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart/:tableId/items/:dishId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const rawQty = req.query?.quantity ?? req.body?.quantity;
      const result = removeFromCart({
        tableId,
        dishIdOrName: req.params.dishId,
        ...(rawQty !== undefined ? { quantity: Number(rawQty) } : {}),
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Order & waiter endpoints
  app.post('/api/orders/:tableId/confirm-preview', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const result = prepareOrderConfirmation({ tableId });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:tableId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const result = placeOrder({
        tableId,
        confirmed: req.body?.confirmed,
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/waiter/:tableId', (req, res, next) => {
    try {
      const tableId = normalizeTableId(req.params.tableId);
      const result = callWaiter({
        tableId,
        reason: req.body?.reason,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Restaurant dashboard endpoints
  app.get('/api/dashboard', (req, res, next) => {
    try {
      res.json({
        ok: true,
        restaurant: RESTAURANT_INFO,
        tables: TABLES,
        orderStatuses: ORDER_STATUSES,
        orders: listOrders(),
        waiterCalls: listWaiterCalls(),
        menu: getEffectiveMenu({ includeUnavailable: true }),
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/dashboard/orders/:orderId/status', (req, res, next) => {
    try {
      const result = updateOrderStatus({
        orderId: req.params.orderId,
        status: req.body?.status,
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/dashboard/menu/:dishId/availability', (req, res, next) => {
    try {
      const result = setDishAvailability({
        dishId: req.params.dishId,
        available: req.body?.available,
      });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/dashboard/waiter-calls/:id/acknowledge', (req, res, next) => {
    try {
      const result = acknowledgeWaiterCall({ id: req.params.id });
      if (!result.ok) {
        res.status(errorStatusForCode(result.code)).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // SSE stream
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    res.write(': connected\n\n');
    res.write(formatSseMessage('connected', { ok: true, timestamp: new Date().toISOString() }));

    const unsubscribe = subscribeStoreEvents((envelope) => {
      if (!res.writableEnded) {
        res.write(formatSseMessage(envelope.type, envelope.data, envelope.id));
      }
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25000);
    if (typeof heartbeat.unref === 'function') {
      heartbeat.unref();
    }

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Serve built client static files & SPA index.html fallback when available
  if (fs.existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    const indexHtmlPath = path.join(CLIENT_DIST_DIR, 'index.html');
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
        return;
      }
      next();
    });
  }

  // Unknown API routes return JSON 404
  app.use('/api', (req, res) => {
    res.status(404).json({
      ok: false,
      code: 'NOT_FOUND',
      error: `Endpoint ${req.method} ${req.originalUrl} not found.`,
    });
  });

  // Error handling middleware (never leak secrets)
  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_JSON',
        error: 'Malformed JSON request body.',
      });
      return;
    }

    if (
      err?.code === 'VALIDATION_ERROR' ||
      err?.code === 'INVALID_TABLE_ID' ||
      err?.code === 'UNSUPPORTED_LANGUAGE' ||
      err?.code === 'INVALID_AVAILABILITY'
    ) {
      res.status(400).json({
        ok: false,
        code: err.code,
        error: err.message,
      });
      return;
    }

    console.error('[server] Unhandled error:', err?.message || 'Internal error');
    res.status(500).json({
      ok: false,
      code: 'INTERNAL_ERROR',
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}

function isMainEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    return (
      fs.realpathSync(path.resolve(process.argv[1])) ===
      fs.realpathSync(__filename)
    );
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
}

if (isMainEntrypoint()) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    const caps = getRuntimeCapabilities();
    console.log(
      `[wisper] ${RESTAURANT_INFO.name} server listening on http://0.0.0.0:${PORT} (ai=${caps.aiProvider}, voice=${caps.voiceProvider})`
    );
  });
}
