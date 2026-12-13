import { useLayoutEffect, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { HomeIntro } from './HomeIntro';
import { KitchenIntro } from './KitchenIntro';
import { FloorIntro } from './FloorIntro';
import type { IntroProps } from './introKit';

/**
 * Each screen has its own opening, played the first time that screen is opened in a tab:
 * home writes the headline, the kitchen rail fills up, and the floor's tables set down and call.
 * The diner's table app opens on its own language board instead.
 * Skipped entirely when the device asks for reduced motion.
 */
const INTROS: Record<string, ComponentType<IntroProps>> = {
  '/': HomeIntro,
  '/chef': KitchenIntro,
  '/staff': FloorIntro,
};

const seenKey = (path: string) => `sd-intro-seen:${path}`;

function claimFirstVisit(path: string) {
  try {
    if (sessionStorage.getItem(seenKey(path)) === '1') return false;
    sessionStorage.setItem(seenKey(path), '1');
    return true;
  } catch {
    return true;
  }
}

export function IntroSplash() {
  const { pathname } = useLocation();
  const reducedMotion = useReducedMotion();
  const [playing, setPlaying] = useState<string | null>(null);

  // Layout effect: the intro is up before the new screen first paints.
  useLayoutEffect(() => {
    if (reducedMotion || !(pathname in INTROS)) return;
    if (claimFirstVisit(pathname)) {
      // Mark it now, before the screen's own effects run, so it can hold its entrance (useIntroDone)
      document.documentElement.dataset.intro = 'on';
      setPlaying(pathname);
    }
  }, [pathname, reducedMotion]);

  const finish = () => {
    delete document.documentElement.dataset.intro;
    setPlaying(null);
  };

  const Intro = playing ? INTROS[playing] : null;

  return (
    <AnimatePresence>{Intro && playing && <Intro key={playing} onDone={finish} />}</AnimatePresence>
  );
}
