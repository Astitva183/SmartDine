import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  AddToCartSchema,
  AssistantMessageSchema,
  DINER_LANGUAGE_INFO,
  isProtectedModifier,
  ReplaceCartSchema,
  ServiceRequestCreateSchema,
  SpeechRequestSchema,
  StartSessionSchema,
  UpdateSessionSchema,
  type AssistantReply,
  type CartLine,
  type DinerLanguage,
  type DinerMenuItem,
  type DinerPreferences,
  type TableSession,
} from '@smartdine/shared';
import { normaliseAvoid } from '../diner/menuDetails.js';
import type { DinerRepository } from '../db/dinerRepository.js';
import { HttpError } from '../db/repository.js';
import { runAssistantTurn } from '../diner/assistantService.js';
import { toOrderView } from '../diner/billing.js';
import { applyCartOperations, newLineId, summariseCart } from '../diner/cart.js';
import { DEFAULT_SUGGESTIONS, say } from '../diner/strings.js';
import { replyLanguageFor } from '../diner/spokenLanguage.js';
import { SARVAM_MAX_FILE_BYTES, SttServiceError, buildMenuKeyterms, transcribeWithSarvam } from '../stt/sarvamService.js';
import { synthesizeWithSarvam, TtsServiceError } from '../tts/sarvamTts.js';
import { isUuid } from '../utils.js';
import { buildSessionView, byIdMap, loadDinerMenu, requireRepo, sendError, type DinerDeps } from './dinerShared.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: SARVAM_MAX_FILE_BYTES, files: 1 } });

/** At most 30 assistant messages per table session in 10 minutes, to protect the model quota. */
const WINDOW_MS = 10 * 60_000;
const MAX_TURNS = 30;
const turns = new Map<string, number[]>();
function overLimit(sessionId: string, now = Date.now(), max = MAX_TURNS) {
  if (turns.size > 500) {
    for (const [key, times] of turns) {
      if (times.every((t) => now - t >= WINDOW_MS)) turns.delete(key);
    }
  }
  const recent = (turns.get(sessionId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  turns.set(sessionId, recent);
  return recent.length > max;
}

const sessionLocks = new Map<string, Promise<unknown>>();
function withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const prev = sessionLocks.get(sessionId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.then(
    () => {
      if (sessionLocks.get(sessionId) === tail) sessionLocks.delete(sessionId);
    },
    () => {
      if (sessionLocks.get(sessionId) === tail) sessionLocks.delete(sessionId);
    }
  );
  sessionLocks.set(sessionId, tail);
  return next;
}

/** Checks every cart line against the live menu: real dish, available, known notes (dietary ones always allowed, as on the kitchen side). */
function validateCartLines(lines: Array<Omit<CartLine, 'line_id'> & { line_id?: string }>, menu: DinerMenuItem[]): CartLine[] {
  const byId = byIdMap(menu);
  return lines.map((l) => {
    const item = byId.get(l.menu_item_id);
    if (!item) throw new HttpError(400, `"${l.menu_item_id}" is not on the menu.`, 'UNKNOWN_ITEM');
    if (!item.available) throw new HttpError(409, `${item.name} is not available right now.`, 'UNAVAILABLE');
    const known = (m: string) => item.valid_modifiers.some((v) => v.toLowerCase() === m.toLowerCase()) || isProtectedModifier(m);
    const bad = l.modifiers.filter((m) => !known(m));
    if (bad.length) throw new HttpError(400, `${item.name} cannot be made "${bad.join('", "')}".`, 'INVALID_MODIFIER');
    return {
      line_id: l.line_id || newLineId(),
      menu_item_id: item.id,
      quantity: l.quantity,
      modifiers: l.modifiers.map((m) => item.valid_modifiers.find((v) => v.toLowerCase() === m.toLowerCase()) ?? m.trim().toLowerCase()),
    };
  });
}

export function createSessionsRouter(deps: DinerDeps): Router {
  const router = Router();

  /** Loads the session named in the URL, or answers 400/404 and returns null. */
  async function sessionFrom(req: Request, res: Response, repo: DinerRepository): Promise<TableSession | null> {
    if (!isUuid(String(req.params.id))) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return null;
    }
    const session = await repo.getSession(String(req.params.id));
    if (!session) {
      res.status(404).json({ error: 'Session not found. Scan the table QR again.', code: 'SESSION_NOT_FOUND' });
      return null;
    }
    return session;
  }

  function assertOpen(session: TableSession) {
    if (session.status === 'closed') throw new HttpError(409, 'This table session is closed. Scan the table QR again.', 'SESSION_CLOSED');
  }

  // Scan the table QR: start the table's session, or join the one already running
  router.post('/', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = StartSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid session request', details: parsed.error.flatten() });
      return;
    }
    try {
      const table = await repo.getTable(parsed.data.table_number);
      if (!table || !table.active) throw new HttpError(404, `Table ${parsed.data.table_number} is not set up.`, 'UNKNOWN_TABLE');
      if (deps.env.requireTableToken || parsed.data.token) {
        const given = Buffer.from(parsed.data.token ?? '');
        const want = Buffer.from(table.qr_token);
        if (given.length !== want.length || !timingSafeEqual(given, want)) {
          throw new HttpError(403, 'This QR code is not valid for the table. Please scan the code on your table.', 'BAD_TABLE_TOKEN');
        }
      }
      const opened = await repo.openSession(table.table_number, parsed.data.language);
      let session = opened.session;
      if (opened.joined && parsed.data.language && parsed.data.language !== session.language) {
        session = await repo.updateSession(session.id, { language: parsed.data.language });
      }
      const view = await buildSessionView(deps, repo, session);
      res.status(opened.joined ? 200 : 201).json({
        ...view,
        joined: opened.joined,
        greeting: say(session.language, 'hello'),
        suggestions: DEFAULT_SUGGESTIONS[session.language],
      });
    } catch (err) {
      sendError(res, err, 'Failed to start table session');
    }
  });

  router.get('/:id', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      res.json(await buildSessionView(deps, repo, session));
    } catch (err) {
      sendError(res, err, 'Failed to load session');
    }
  });

  router.patch('/:id', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = UpdateSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid session update', details: parsed.error.flatten() });
      return;
    }
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      assertOpen(session);
      const { preferences, ...rest } = parsed.data;
      const patch: Parameters<DinerRepository['updateSession']>[1] = { ...rest };
      if (preferences) {
        // The menu filter sends the whole set; null clears a limit
        const next: DinerPreferences = {};
        if (preferences.veg_only) next.veg_only = true;
        const avoid = preferences.avoid !== undefined
          ? normaliseAvoid(preferences.avoid)
          : (session.preferences.avoid ?? []);
        if (avoid.length) next.avoid = avoid;
        if (preferences.max_spice !== undefined && preferences.max_spice !== null) next.max_spice = preferences.max_spice;
        else if (preferences.max_spice === undefined && session.preferences.max_spice !== undefined) next.max_spice = session.preferences.max_spice;
        if (preferences.budget) next.budget = preferences.budget;
        else if (preferences.budget === undefined && session.preferences.budget) next.budget = session.preferences.budget;
        patch.preferences = next;
      }
      const updated = await repo.updateSession(session.id, patch);
      res.json(await buildSessionView(deps, repo, updated));
    } catch (err) {
      sendError(res, err, 'Failed to update session');
    }
  });

  router.get('/:id/messages', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      const messages = await repo.recentMessages(session.id, 50);
      res.json({ messages });
    } catch (err) {
      sendError(res, err, 'Failed to load conversation');
    }
  });

  // Clear the conversation: the diner starts the chat over. The assistant forgets it too,
  // since it reads its recent history from these rows. The cart, preferences and order stay.
  router.delete('/:id/messages', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      await withSessionLock(session.id, () => repo.clearMessages(session.id));
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err, 'Failed to clear the conversation');
    }
  });

  // Replace the whole cart (the cart sheet's +, - and remove)
  router.put('/:id/cart', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    if (!isUuid(String(req.params.id))) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const parsed = ReplaceCartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart', details: parsed.error.flatten() });
      return;
    }
    try {
      await withSessionLock(String(req.params.id), async () => {
        const [session, menu] = await Promise.all([sessionFrom(req, res, repo), loadDinerMenu(deps)]);
        if (!session) return;
        assertOpen(session);
        const cart = validateCartLines(parsed.data.lines, menu);
        const updated = await repo.updateSession(session.id, {
          cart,
          ...(parsed.data.order_note !== undefined ? { order_note: parsed.data.order_note } : {}),
        });
        res.json(await buildSessionView(deps, repo, updated, menu));
      });
    } catch (err) {
      sendError(res, err, 'Failed to update cart');
    }
  });

  // "Add to cart" on a dish card
  router.post('/:id/cart/items', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    if (!isUuid(String(req.params.id))) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const parsed = AddToCartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart item', details: parsed.error.flatten() });
      return;
    }
    try {
      await withSessionLock(String(req.params.id), async () => {
        const [session, menu] = await Promise.all([sessionFrom(req, res, repo), loadDinerMenu(deps)]);
        if (!session) return;
        assertOpen(session);
        const [line] = validateCartLines([parsed.data], menu);
        const cart = applyCartOperations(session.cart, [{ op: 'add_item', menu_item_id: line.menu_item_id, quantity: line.quantity, modifiers: line.modifiers }]);
        const updated = await repo.updateSession(session.id, { cart });
        res.status(201).json(await buildSessionView(deps, repo, updated, menu));
      });
    } catch (err) {
      sendError(res, err, 'Failed to add to cart');
    }
  });

  /** One assistant turn, shared by typed and spoken messages. */
  async function assistantTurn(
    repo: DinerRepository,
    session: TableSession,
    message: string,
    via: 'text' | 'voice' | 'chip',
    opts: { heard?: string; speak?: boolean; language?: DinerLanguage } = {}
  ): Promise<AssistantReply> {
    const { heard, speak } = opts;
    // The reply language: the table's, unless the diner was heard speaking another one
    const lang = opts.language ?? session.language;
    const asked = lang === session.language ? session : { ...session, language: lang };
    const menu = await loadDinerMenu(deps);
    const byId = byIdMap(menu);
    const [history, ticket] = await Promise.all([
      repo.recentMessages(session.id, 8),
      session.ticket_id ? repo.getTicket(session.ticket_id) : Promise.resolve(null),
    ]);
    const order = ticket ? toOrderView(ticket, byId, false) : null;

    const turn = await runAssistantTurn(
      { env: deps.env, restaurant: deps.restaurant, session: asked, menu, history: history.map((h) => ({ role: h.role, content: h.content })), order },
      message
    );

    const updated = await repo.updateSession(session.id, { cart: turn.cart, preferences: turn.preferences });
    const request = turn.staff_request
      ? await repo.createServiceRequest({ table_number: session.table_number, session_id: session.id, kind: turn.staff_request.kind, note: turn.staff_request.note })
      : null;

    await repo.addMessages(session.id, [
      { role: 'diner', content: message, language: lang, intent: null, recommended: [], via },
      { role: 'assistant', content: turn.reply, language: lang, intent: turn.intent, recommended: turn.recommendations.map((r) => r.menu_item_id), via: 'text' },
    ]);

    // Sarvam speaks the reply. If it fails, the diner still gets the text.
    let speech: AssistantReply['speech'];
    let speechError: string | undefined;
    if (speak) {
      try {
        const clip = await synthesizeWithSarvam(deps.env, { text: turn.reply, language: lang });
        speech = { audio_base64: clip.audio.toString('base64'), mime: clip.mime, voice: clip.voice };
      } catch (err) {
        speech = null;
        speechError = err instanceof TtsServiceError ? err.message : 'Speech is unavailable right now.';
        console.warn('[SmartDine] Text-to-speech failed:', speechError);
      }
    }

    return {
      ...(speak ? { speech, ...(speechError ? { speech_error: speechError } : {}) } : {}),
      reply: turn.reply,
      intent: turn.intent,
      recommendations: turn.recommendations,
      dish_info_id: turn.dish_info_id,
      applied_operations: turn.applied_operations,
      question: turn.question,
      confirm_order: turn.confirm_order,
      service_request: request ? { id: request.id, kind: request.kind } : null,
      suggestions: turn.suggestions.length ? turn.suggestions : DEFAULT_SUGGESTIONS[lang],
      ...(heard !== undefined ? { heard } : {}),
      cart: summariseCart(updated.cart, byId),
      preferences: updated.preferences,
      provider: turn.provider,
      language: lang,
    };
  }

  router.post('/:id/assistant', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const sid = String(req.params.id);
    if (!isUuid(sid)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const parsed = AssistantMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message is required (1 to 500 characters).', details: parsed.error.flatten() });
      return;
    }
    try {
      if (overLimit(sid)) throw new HttpError(429, 'Too many messages. Please wait a minute, or call a staff member.', 'RATE_LIMITED');
      await withSessionLock(sid, async () => {
        const session = await sessionFrom(req, res, repo);
        if (!session) return;
        assertOpen(session);
        res.json(await assistantTurn(repo, session, parsed.data.message, parsed.data.via ?? 'text', { speak: parsed.data.speak, language: parsed.data.language }));
      });
    } catch (err) {
      sendError(res, err, 'The assistant could not answer. Please try again.');
    }
  });

  const receiveAudio = (req: Request, res: Response, next: NextFunction) => {
    upload.single('audio')(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Recording is too long. Keep it under 30 seconds.', code: 'FILE_TOO_LARGE' });
        return;
      }
      if (err) {
        res.status(400).json({ error: 'Invalid audio upload.', code: 'INVALID_AUDIO' });
        return;
      }
      next();
    });
  };

  // Speech to text only: the diner sees the words in the text box, can correct them, and
  // sends them like a typed message. auto=true lets Sarvam detect the language (or a mix);
  // the language it settles on comes back so the reply can follow it.
  router.post('/:id/transcribe', receiveAudio, async (req: Request, res: Response) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    if (!req.file) {
      res.status(400).json({ error: 'No audio file in the "audio" field.', code: 'INVALID_AUDIO' });
      return;
    }
    try {
      const sid = String(req.params.id);
      if (!isUuid(sid)) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }
      if (overLimit(`${sid}:stt`, Date.now(), 30)) throw new HttpError(429, 'Too many recordings. Please wait a minute, or type your question.', 'RATE_LIMITED');
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      assertOpen(session);
      const auto = String(req.body?.auto ?? 'false') === 'true';
      const stt = await transcribeWithSarvam(deps.env, {
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        originalname: req.file.originalname,
        languageCode: auto ? 'unknown' : DINER_LANGUAGE_INFO[session.language].sttCode,
        mode: 'codemix',
        keyterms: buildMenuKeyterms(await loadDinerMenu(deps)),
      });
      const text = stt.transcript.trim().slice(0, 500);
      if (!text) {
        res.status(422).json({ error: 'I could not hear anything. Please try again, a little closer to the phone.', code: 'EMPTY_TRANSCRIPT' });
        return;
      }
      const language = auto ? replyLanguageFor(session.language, stt.languageCode, text) : session.language;
      res.json({ text, language });
    } catch (err) {
      if (err instanceof SttServiceError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      sendError(res, err, 'Could not turn the recording into text. Please try again.');
    }
  });

  // Speak to the assistant: audio in, the same reply out, plus what was heard
  router.post(
    '/:id/assistant/voice',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('audio')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'Recording is too long. Keep it under 30 seconds.', code: 'FILE_TOO_LARGE' });
          return;
        }
        if (err) {
          res.status(400).json({ error: 'Invalid audio upload.', code: 'INVALID_AUDIO' });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const repo = requireRepo(deps, res);
      if (!repo) return;
      if (!req.file) {
        res.status(400).json({ error: 'No audio file in the "audio" field.', code: 'INVALID_AUDIO' });
        return;
      }
      try {
        const sid = String(req.params.id);
        if (!isUuid(sid)) {
          res.status(400).json({ error: 'Invalid session ID.' });
          return;
        }
        if (overLimit(sid)) throw new HttpError(429, 'Too many messages. Please wait a minute, or call a staff member.', 'RATE_LIMITED');
        const initialSession = await sessionFrom(req, res, repo);
        if (!initialSession) return;
        assertOpen(initialSession);
        const menu = await loadDinerMenu(deps);
        // auto=true: Sarvam works out the language itself, so a diner can speak any of the six,
        // or mix them, whatever language the table picked. Code-mix mode keeps each word in its own script.
        const auto = String(req.body?.auto ?? 'false') === 'true';
        const stt = await transcribeWithSarvam(deps.env, {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          originalname: req.file.originalname,
          languageCode: auto ? 'unknown' : DINER_LANGUAGE_INFO[initialSession.language].sttCode,
          mode: 'codemix',
          keyterms: buildMenuKeyterms(menu),
        });
        const heard = stt.transcript.trim();
        const language = auto ? replyLanguageFor(initialSession.language, stt.languageCode, heard) : undefined;
        if (!heard) {
          res.status(422).json({ error: 'I could not hear anything. Please try again, a little closer to the phone.', code: 'EMPTY_TRANSCRIPT' });
          return;
        }
        // Spoken to, so it speaks back, unless the client sends speak=false
        const speak = String(req.body?.speak ?? 'true') !== 'false';
        await withSessionLock(sid, async () => {
          const freshSession = await sessionFrom(req, res, repo);
          if (!freshSession) return;
          assertOpen(freshSession);
          res.json(await assistantTurn(repo, freshSession, heard.slice(0, 500), 'voice', { heard, speak, language }));
        });
      } catch (err) {
        if (err instanceof SttServiceError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        sendError(res, err, 'The assistant could not answer. Please try again.');
      }
    }
  );

  // Say any text aloud in the table's language (the greeting, a dish description, a replay)
  router.post('/:id/speech', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = SpeechRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Text is required (up to 600 characters).' });
      return;
    }
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      if (overLimit(`${session.id}:speech`, Date.now(), 60)) throw new HttpError(429, 'Too many requests. Please wait a minute.', 'RATE_LIMITED');
      const clip = await synthesizeWithSarvam(deps.env, { text: parsed.data.text, language: parsed.data.language ?? session.language });
      res.setHeader('Content-Type', clip.mime);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Voice', clip.voice);
      res.send(clip.audio);
    } catch (err) {
      if (err instanceof TtsServiceError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      sendError(res, err, 'Failed to speak');
    }
  });

  // Place order: the cart goes to the kitchen display as a ticket
  router.post('/:id/order', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const sid = String(req.params.id);
    if (!isUuid(sid)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const orderNote = typeof req.body?.order_note === 'string' ? req.body.order_note.slice(0, 250) : undefined;
    try {
      await withSessionLock(sid, async () => {
        let session = await sessionFrom(req, res, repo);
        if (!session) return;
        assertOpen(session);
        if (orderNote !== undefined && orderNote !== session.order_note) {
          session = { ...session, order_note: orderNote };
        }
        const menu = await loadDinerMenu(deps);
        const byId = byIdMap(menu);
        // If some items sold out after being added, report them and still place the available ones
        const unavailableNames: string[] = [];
        const availableCart = session.cart.filter((line) => {
          const item = byId.get(line.menu_item_id);
          if (item && !item.available) {
            if (!unavailableNames.includes(item.name)) unavailableNames.push(item.name);
            return false;
          }
          return true;
        });
        if (availableCart.length === 0 && unavailableNames.length > 0) {
          throw new HttpError(409, `${unavailableNames.join(', ')} is not available right now.`, 'UNAVAILABLE');
        }
        validateCartLines(availableCart, menu);
        const { ticket, added_to_existing } = await repo.placeOrder({ ...session, cart: availableCart });
        res.status(201).json({
          order: toOrderView(ticket, byId, false),
          added_to_existing,
          ...(unavailableNames.length ? { unavailable_items: unavailableNames } : {}),
        });
      });
    } catch (err) {
      sendError(res, err, 'Failed to place order');
    }
  });

  // "Call staff", "Water", "Bill" buttons
  router.post('/:id/service-requests', async (req, res) => {
    const repo = requireRepo(deps, res);
    if (!repo) return;
    const parsed = ServiceRequestCreateSchema.omit({ session_id: true }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }
    try {
      const session = await sessionFrom(req, res, repo);
      if (!session) return;
      assertOpen(session);
      const request = await repo.createServiceRequest({ table_number: session.table_number, session_id: session.id, ...parsed.data });
      res.status(201).json({ request });
    } catch (err) {
      sendError(res, err, 'Failed to call staff');
    }
  });

  return router;
}
