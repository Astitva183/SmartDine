import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { BatteryFull, Signal, Wifi } from 'lucide-react';
import { LiveBackdrop, type SceneName } from './LiveBackdrop';
import { DishCloud } from '../diner/DishCloud';
import { ScreenScene } from './ScreenScene';

/*
 * On a laptop or desktop the diner app is shown inside a phone, so it reads as the
 * diner's screen (in demos, on the projector). Real phones and tablets get the app as is.
 *
 * The app area carries a transform, which makes it the containing block for the app's
 * `position: fixed` parts: the mic bar, tab bar, sheets and toasts stay inside the phone.
 * Its scroller is marked `data-phone-scroll` so code that scrolls the page can find it.
 *
 * Outside the phone is the app's own wall: the live backdrop for the current tab and the
 * floating dishes. The phone's screen is frosted glass over it, so the page inside keeps
 * its light, translucent look and the wall shows through softly.
 */

const DESKTOP = '(min-width: 900px) and (hover: hover) and (pointer: fine)';

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
const isDesktop = () => window.matchMedia(DESKTOP).matches;

const PhoneContext = createContext<{ setScene: (scene: SceneName) => void } | null>(null);
/** True when the page is drawn inside the desktop phone frame. */
export const useInPhoneFrame = () => useContext(PhoneContext) !== null;
/** Tells the wall outside the phone which scene to show (the page's current tab). */
export function usePhoneScene(scene: SceneName) {
  const ctx = useContext(PhoneContext);
  useEffect(() => {
    ctx?.setScene(scene);
  }, [ctx, scene]);
}

/** Scrolls whatever holds the page: the phone's screen on desktop, the window on a phone. */
export function scrollPageToEnd(behavior: ScrollBehavior) {
  const scroller = document.querySelector<HTMLElement>('[data-phone-scroll]');
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior });
  else window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="tnum">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: false })}</span>;
}

export function PhoneFrame({ children }: { children: ReactNode }) {
  const desktop = useSyncExternalStore(subscribe, isDesktop, () => false);
  const [scene, setScene] = useState<SceneName>('ask');
  const [ctx] = useState(() => ({ setScene }));
  if (!desktop) return <>{children}</>;

  return (
    <div className="phone-stage fixed inset-0 isolate flex items-center justify-center overflow-hidden">
      <LiveBackdrop scene={scene} />
      <DishCloud />
      {/* The phone body: a dark glass bezel with side buttons */}
      <div className="phone-shell relative shrink-0 rounded-[56px]">
        <span aria-hidden="true" className="absolute top-[150px] -left-[14px] h-[34px] w-[3px] rounded-l bg-[rgba(17,34,27,0.85)]" />
        <span aria-hidden="true" className="absolute top-[200px] -left-[14px] h-[58px] w-[3px] rounded-l bg-[rgba(17,34,27,0.85)]" />
        <span aria-hidden="true" className="absolute top-[270px] -left-[14px] h-[58px] w-[3px] rounded-l bg-[rgba(17,34,27,0.85)]" />
        <span aria-hidden="true" className="absolute top-[220px] -right-[14px] h-[86px] w-[3px] rounded-r bg-[rgba(17,34,27,0.85)]" />

        {/* The screen: its own background, separate from the wall outside */}
        <div className="phone-screen relative flex h-full w-full flex-col overflow-hidden rounded-[45px]">
          {/* The tab's own surface: a tint on the glass and one faint drawing, behind the app */}
          <ScreenScene scene={scene} />
          <div aria-hidden="true" className="phone-status relative z-[80] flex h-[36px] shrink-0 items-center justify-between px-7 text-[13px] font-semibold text-chalk">
            <Clock />
            <span className="absolute top-[8px] left-1/2 h-[22px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
            <span className="flex items-center gap-1.5">
              <Signal className="h-3.5 w-3.5" />
              <Wifi className="h-3.5 w-3.5" />
              <BatteryFull className="h-4 w-4" />
            </span>
          </div>
          <div className="phone-app relative min-h-0 flex-1 overflow-hidden [transform:translateZ(0)]">
            <div data-phone-scroll className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <PhoneContext.Provider value={ctx}>{children}</PhoneContext.Provider>
            </div>
          </div>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-[7px] left-1/2 z-[80] h-[5px] w-[120px] -translate-x-1/2 rounded-full bg-ink/30" />
        </div>
      </div>
    </div>
  );
}
