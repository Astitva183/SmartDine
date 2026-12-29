import { DISH_PHOTO_IDS, dishPhotoUrl } from '../data/dishPhotos';

/*
 * Loads the dish photos once, in the background, and keeps them decoded in memory for as
 * long as the page is open. A screen that shows a dish again (switching tabs, opening a
 * sheet) then draws it at once, with no network round trip and no fade-in.
 */

const held = new Map<string, HTMLImageElement>();

function load(url: string): Promise<void> {
  if (held.has(url)) return Promise.resolve();
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  held.set(url, img);
  return img.decode().catch(() => {
    // A photo that fails falls back to the dish's letter where it is shown
  });
}

/** Phones on a slow or metered connection only get the small photos up front */
function saveData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(c?.saveData) || c?.effectiveType === '2g' || c?.effectiveType === 'slow-2g';
}

const idle = (fn: () => void) => {
  // Safari has no requestIdleCallback
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 2500 });
  else setTimeout(fn, 600);
};

let started = false;

/** Small photos first, four at a time; the big ones after, while the phone is idle. */
export function warmDishPhotos(ids: string[] = DISH_PHOTO_IDS) {
  if (started || typeof window === 'undefined') return;
  started = true;
  const run = async (urls: string[]) => {
    for (let i = 0; i < urls.length; i += 4) await Promise.all(urls.slice(i, i + 4).map(load));
  };
  idle(async () => {
    await run(ids.map((id) => dishPhotoUrl(id, 'small')).filter((u): u is string => Boolean(u)));
    if (!saveData()) idle(() => void run(ids.map((id) => dishPhotoUrl(id)).filter((u): u is string => Boolean(u))));
  });
}
