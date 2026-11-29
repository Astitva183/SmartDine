import { TABLES } from '../../../shared/menuData.mjs';

const VALID_TABLE_SET = new Set(TABLES.map((t) => String(t)));

export function parseRoute(pathname = window.location.pathname) {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';

  if (clean === '/') {
    return { screen: 'launcher', path: '/' };
  }

  if (clean === '/dashboard') {
    return { screen: 'dashboard', path: '/dashboard' };
  }

  const tableMenuMatch = clean.match(/^\/table\/([^/]+)\/menu$/i);
  if (tableMenuMatch) {
    const rawId = decodeURIComponent(tableMenuMatch[1]);
    const tableId = VALID_TABLE_SET.has(rawId) ? rawId : '1';
    return {
      screen: 'table',
      tableId,
      tab: 'menu',
      invalidTable: !VALID_TABLE_SET.has(rawId),
      path: `/table/${tableId}/menu`,
    };
  }

  const tableMatch = clean.match(/^\/table\/([^/]+)$/i);
  if (tableMatch) {
    const rawId = decodeURIComponent(tableMatch[1]);
    const tableId = VALID_TABLE_SET.has(rawId) ? rawId : '1';
    return {
      screen: 'table',
      tableId,
      tab: 'assistant',
      invalidTable: !VALID_TABLE_SET.has(rawId),
      path: `/table/${tableId}`,
    };
  }

  return { screen: 'launcher', path: '/' };
}

export function navigateTo(path, { replace = false } = {}) {
  const current = window.location.pathname;
  if (current === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
