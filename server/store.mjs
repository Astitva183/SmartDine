import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import {
  TABLES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
} from '../shared/menuData.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DEFAULT_ENV_PATH = path.join(ROOT_DIR, '.env');
export const DEFAULT_STATE_PATH = path.join(ROOT_DIR, 'data', 'state.json');

export const ORDER_STATUSES = Object.freeze(['New', 'Preparing', 'Ready', 'Served']);

export const SSE_EVENT_TYPES = Object.freeze([
  'order_created',
  'order_updated',
  'menu_updated',
  'cart_updated',
  'waiter_called',
]);

export const storeEvents = new EventEmitter();
storeEvents.setMaxListeners(100);

let activeStatePath = null;
let sseEventSeq = 0;

/**
 * Safely parse and load environment variables from .env at startup.
 * Never throws if the .env file does not exist and preserves pre-set process.env values.
 */
export function loadEnv(envPath = DEFAULT_ENV_PATH, { override = false } = {}) {
  const loaded = {};
  try {
    if (!fs.existsSync(envPath)) {
      return loaded;
    }
    const raw = fs.readFileSync(envPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const rawLine of lines) {
      let line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('export ')) {
        line = line.slice(7).trim();
      }
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = line.slice(0, eqIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
        (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
      ) {
        value = value.slice(1, -1);
      } else {
        const commentIdx = value.indexOf(' #');
        if (commentIdx !== -1) {
          value = value.slice(0, commentIdx).trim();
        }
      }

      loaded[key] = value;
      if (override || process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch {
    // Intentionally swallow errors so missing/unreadable .env never crashes startup.
  }
  return loaded;
}

// Load .env automatically on startup when store.mjs is imported.
loadEnv();

export function getStateFilePath() {
  if (activeStatePath) return activeStatePath;
  if (process.env.WISPER_STATE_FILE) {
    return path.resolve(process.env.WISPER_STATE_FILE);
  }
  return DEFAULT_STATE_PATH;
}

export function setStateFilePath(customPath) {
  activeStatePath = customPath ? path.resolve(customPath) : null;
}

function clone(value) {
  return structuredClone(value);
}

export function createValidationError(message, code = 'VALIDATION_ERROR', details = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, details);
  return err;
}

/**
 * Normalize table identifiers like 1, "1", "table-1", "Table 1", "t1" -> "1".."8".
 */
export function normalizeTableId(tableId) {
  if (tableId === undefined || tableId === null) {
    throw createValidationError('tableId is required (tables 1..8).', 'INVALID_TABLE_ID');
  }
  const raw = String(tableId).trim();
  const match = raw.match(/^(?:table[\s_-]*|t)?([1-8])$/i);
  if (!match) {
    throw createValidationError(
      `Invalid tableId "${raw}". Valid tables are ${TABLES.join(', ')}.`,
      'INVALID_TABLE_ID',
      { tableId: raw }
    );
  }
  return match[1];
}

/**
 * Normalize language codes or names ("kn", "kn-IN", "Kannada") -> "en"|"hi"|"kn"|"ta"|"te".
 */
export function normalizeLanguageCode(language) {
  if (language === undefined || language === null || language === '') {
    return 'en';
  }
  const raw = String(language).trim().toLowerCase();
  if (SUPPORTED_LANGUAGE_CODES.includes(raw)) {
    return raw;
  }
  const prefix = raw.split(/[-_]/)[0];
  if (SUPPORTED_LANGUAGE_CODES.includes(prefix)) {
    return prefix;
  }
  const matched = SUPPORTED_LANGUAGES.find(
    (lang) =>
      lang.name.toLowerCase() === raw ||
      lang.nativeName.toLowerCase() === raw ||
      lang.bcp47.toLowerCase() === raw
  );
  if (matched) return matched.code;
  throw createValidationError(
    `Unsupported language "${language}". Supported: ${SUPPORTED_LANGUAGE_CODES.join(', ')}.`,
    'UNSUPPORTED_LANGUAGE',
    { language }
  );
}

export function normalizeDietaryPrefs(prefs = {}, fallback = null) {
  const base = fallback || {
    vegetarian: false,
    vegan: false,
    jain: false,
    noOnionGarlic: false,
    allergies: [],
  };
  const allergiesSource =
    prefs.allergies !== undefined ? prefs.allergies : base.allergies || [];
  const allergies = Array.isArray(allergiesSource)
    ? [...new Set(allergiesSource.map((a) => String(a).trim().toLowerCase()).filter(Boolean))]
    : String(allergiesSource)
        .split(',')
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);

  return {
    vegetarian: Boolean(prefs.vegetarian ?? base.vegetarian),
    vegan: Boolean(prefs.vegan ?? base.vegan),
    jain: Boolean(prefs.jain ?? base.jain),
    noOnionGarlic: Boolean(prefs.noOnionGarlic ?? base.noOnionGarlic),
    allergies,
  };
}

export function createDefaultSession(tableId) {
  const normalizedId = normalizeTableId(tableId);
  const now = new Date().toISOString();
  return {
    tableId: normalizedId,
    language: 'en',
    dietaryPrefs: normalizeDietaryPrefs(),
    history: [],
    cart: [],
    awaitingOrderConfirmation: false,
    confirmationSnapshot: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyState() {
  return {
    menuOverrides: {},
    sessions: {},
    orders: [],
    waiterCalls: [],
    counters: {
      orderSeq: 0,
      waiterSeq: 0,
    },
  };
}

function normalizeState(rawState) {
  const base = createEmptyState();
  if (!rawState || typeof rawState !== 'object') {
    return base;
  }
  const menuOverrides =
    rawState.menuOverrides && typeof rawState.menuOverrides === 'object'
      ? rawState.menuOverrides
      : {};
  const sessions = {};
  if (rawState.sessions && typeof rawState.sessions === 'object') {
    for (const [key, session] of Object.entries(rawState.sessions)) {
      try {
        const id = normalizeTableId(session?.tableId ?? key);
        const def = createDefaultSession(id);
        sessions[id] = {
          ...def,
          ...session,
          tableId: id,
          language: SUPPORTED_LANGUAGE_CODES.includes(session?.language)
            ? session.language
            : 'en',
          dietaryPrefs: normalizeDietaryPrefs(session?.dietaryPrefs, def.dietaryPrefs),
          history: Array.isArray(session?.history) ? session.history : [],
          cart: Array.isArray(session?.cart) ? session.cart : [],
          awaitingOrderConfirmation: Boolean(session?.awaitingOrderConfirmation),
          confirmationSnapshot: session?.confirmationSnapshot || null,
        };
      } catch {
        // Skip invalid legacy keys gracefully.
      }
    }
  }
  const orders = Array.isArray(rawState.orders) ? rawState.orders : [];
  const waiterCalls = Array.isArray(rawState.waiterCalls) ? rawState.waiterCalls : [];
  const counters = {
    orderSeq: Number(rawState.counters?.orderSeq) || orders.length,
    waiterSeq: Number(rawState.counters?.waiterSeq) || waiterCalls.length,
  };
  return {
    menuOverrides,
    sessions,
    orders,
    waiterCalls,
    counters,
  };
}

/**
 * Read the full persistent state from disk.
 */
export function readState() {
  const filePath = getStateFilePath();
  if (!fs.existsSync(filePath)) {
    return createEmptyState();
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) {
    return createEmptyState();
  }
  return normalizeState(JSON.parse(raw));
}

/**
 * Write full state to disk atomically via a same-directory temporary file and rename.
 */
export function writeState(state) {
  const filePath = getStateFilePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const normalized = normalizeState(state);
  const payload = `${JSON.stringify(normalized, null, 2)}\n`;
  const tmpFile = path.join(
    dir,
    `.state.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  );

  try {
    fs.writeFileSync(tmpFile, payload, 'utf8');
    fs.renameSync(tmpFile, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
  return clone(normalized);
}

/**
 * Read, mutate, and atomically persist state. Returns { state, result }.
 */
export function mutateState(mutator) {
  const state = readState();
  const result = mutator(state);
  const saved = writeState(state);
  return { state: saved, result };
}

/**
 * Reset persistent state (primarily for tests/demos).
 */
export function resetState() {
  return writeState(createEmptyState());
}

export function getMenuOverrides() {
  return clone(readState().menuOverrides);
}

export function setMenuOverride(dishId, override) {
  const { state } = mutateState((draft) => {
    draft.menuOverrides[dishId] = {
      ...(draft.menuOverrides[dishId] || {}),
      ...override,
      updatedAt: new Date().toISOString(),
    };
  });
  return clone(state.menuOverrides[dishId]);
}

export function getSession(tableId) {
  const id = normalizeTableId(tableId);
  const state = readState();
  return clone(state.sessions[id] || createDefaultSession(id));
}

export function updateSession(tableId, patchOrUpdater) {
  const id = normalizeTableId(tableId);
  const { state } = mutateState((draft) => {
    const existing = draft.sessions[id] || createDefaultSession(id);
    const next =
      typeof patchOrUpdater === 'function'
        ? patchOrUpdater(clone(existing))
        : { ...existing, ...patchOrUpdater };

    const mergedLanguage =
      next.language !== undefined
        ? normalizeLanguageCode(next.language)
        : existing.language;

    draft.sessions[id] = {
      ...existing,
      ...next,
      tableId: id,
      language: mergedLanguage,
      dietaryPrefs: normalizeDietaryPrefs(
        next.dietaryPrefs ?? existing.dietaryPrefs,
        existing.dietaryPrefs
      ),
      history: Array.isArray(next.history) ? next.history.slice(-100) : existing.history,
      cart: Array.isArray(next.cart) ? next.cart : existing.cart,
      awaitingOrderConfirmation: Boolean(
        next.awaitingOrderConfirmation ?? existing.awaitingOrderConfirmation
      ),
      confirmationSnapshot:
        next.confirmationSnapshot !== undefined
          ? next.confirmationSnapshot
          : existing.confirmationSnapshot,
      updatedAt: new Date().toISOString(),
    };
  });
  return clone(state.sessions[id]);
}

export function appendSessionHistory(tableId, entry) {
  const id = normalizeTableId(tableId);
  const item = {
    id: entry?.id || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: entry?.role || 'user',
    text: String(entry?.text ?? ''),
    language: entry?.language ? normalizeLanguageCode(entry.language) : undefined,
    timestamp: entry?.timestamp || new Date().toISOString(),
    ...(entry?.meta ? { meta: entry.meta } : {}),
  };

  return updateSession(id, (session) => ({
    ...session,
    history: [...session.history, item].slice(-100),
  }));
}

export function resetSession(tableId) {
  const id = normalizeTableId(tableId);
  const fresh = createDefaultSession(id);
  mutateState((draft) => {
    draft.sessions[id] = fresh;
  });
  return clone(fresh);
}

export function getOrdersFromStore() {
  return clone(readState().orders);
}

export function getWaiterCallsFromStore() {
  return clone(readState().waiterCalls);
}

/**
 * Emit an SSE-ready store event.
 */
export function emitStoreEvent(eventType, data) {
  const envelope = {
    id: ++sseEventSeq,
    type: eventType,
    data,
    timestamp: new Date().toISOString(),
  };
  storeEvents.emit(eventType, data, envelope);
  storeEvents.emit('sse', envelope);
  return envelope;
}

/**
 * Subscribe to all SSE store events. Returns an unsubscribe callback.
 */
export function subscribeStoreEvents(listener) {
  storeEvents.on('sse', listener);
  return () => {
    storeEvents.off('sse', listener);
  };
}

/**
 * Format an event envelope into Server-Sent Events wire syntax.
 */
export function formatSseMessage(eventType, data, id = null) {
  const lines = [];
  if (id !== null && id !== undefined) {
    lines.push(`id: ${id}`);
  }
  lines.push(`event: ${eventType}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return `${lines.join('\n')}\n\n`;
}
