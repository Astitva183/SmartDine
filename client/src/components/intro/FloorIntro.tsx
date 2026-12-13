import { useState } from 'react';
import { motion } from 'motion/react';
import { BellRing, Droplets, ShieldAlert } from 'lucide-react';
import { Grain, Parallax, SkipButton, Spotlight, useBeats, usePointerSprings, useSkipKeys, type IntroProps } from './introKit';

/**
 * Floor intro: the dining room from above. The twelve tables set down one by one on the
 * steel floor, then two of them call: table 4 needs an allergy check, table 9 wants water.
 * The call slips fly to the top of the screen, where the real floor view takes over.
 */

const TABLES = Array.from({ length: 12 }, (_, i) => i + 1);
const CALLS: Record<number, { Icon: typeof BellRing; text: string; urgent?: boolean }> = {
  4: { Icon: ShieldAlert, text: 'Table 4: allergy check', urgent: true },
  9: { Icon: Droplets, text: 'Table 9: water' },
};

type Beat = 'enter' | 'set' | 'call' | 'title' | 'leave' | 'skip';
const ORDER: Beat[] = ['enter', 'set', 'call', 'title', 'leave'];

export function FloorIntro({ onDone }: IntroProps) {
  const pointer = usePointerSprings();
  const [beat, setBeat] = useState<Beat>('enter');
  const reached = (b: Beat) => beat === 'skip' || ORDER.indexOf(beat) >= ORDER.indexOf(b);

  useBeats<Beat>(
    [
      [120, 'set'],
      [1250, 'call'],
      [1700, 'title'],
      [3100, 'leave'],
    ],
    (b) => setBeat((cur) => (cur === 'skip' ? cur : b))
  );

  const skip = () => setBeat((b) => (b === 'leave' ? b : 'skip'));
  useSkipKeys(skip);
  const leaving = beat === 'leave' || beat === 'skip';

  return (
    <motion.div
      className="fixed inset-0 z-[100] cursor-pointer overflow-hidden"
      onClick={skip}
      role="presentation"
      aria-label="Floor view intro. Press Escape to skip."
      initial={{ opacity: 1 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: beat === 'skip' ? 0.3 : 0.5, delay: beat === 'leave' ? 0.45 : 0 }}
      onAnimationComplete={() => {
        if (leaving) onDone();
      }}
    >
      {/* Steel floor with the room's light from above */}
      <div aria-hidden="true" className="absolute inset-0" style={{ background: 'radial-gradient(120% 90% at 50% 20%, #F4F6F3 0%, #E8ECE8 45%, #CBD3CD 100%)' }} />
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ backgroundImage: 'radial-gradient(rgba(15,42,29,0.08) 1px, transparent 1px)', backgroundSize: '26px 26px' }}
      />
      <Spotlight pointer={pointer} color="rgba(244,180,0,0.18)" size={460} />
      <Grain opacity={0.1} />

      <motion.div
        className="absolute top-[4vh] left-[5vw] z-10"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: leaving ? 0 : 1, x: 0 }}
        transition={{ duration: 0.45 }}
      >
        <p lang="kn" className="font-kannada text-[1.45rem] leading-none font-bold text-leaf-deep">ನಮ್ಮ ದರ್ಶಿನಿ</p>
        <p className="mt-1 font-semibold text-ink-2">Floor</p>
      </motion.div>

      {/* The room, from above */}
      <Parallax pointer={pointer} depth={-14} className="absolute inset-x-0 top-[15vh] z-10 flex justify-center px-6">
        <div className="grid grid-cols-4 gap-[min(3.2vw,28px)]">
          {TABLES.map((n, i) => {
            const call = CALLS[n];
            const calling = Boolean(call) && reached('call');
            return (
              <motion.div
                key={n}
                className="relative"
                initial={{ opacity: 0, scale: 0.4, y: -40 }}
                animate={
                  leaving
                    ? { opacity: 0, scale: 0.9, y: 20, transition: { duration: 0.35, delay: (i % 4) * 0.03 } }
                    : reached('set')
                      ? { opacity: 1, scale: 1, y: 0 }
                      : { opacity: 0, scale: 0.4, y: -40 }
                }
                transition={{ type: 'spring', stiffness: 260, damping: 20, delay: ((i % 4) + Math.floor(i / 4)) * 0.07 }}
              >
                <div
                  className={`flex h-[min(15vw,104px)] w-[min(15vw,104px)] items-center justify-center rounded-[26%] shadow-[0_14px_26px_-14px_rgba(15,42,29,0.6)] transition-colors duration-300 ${
                    calling ? (call?.urgent ? 'bg-kumkum text-paper' : 'bg-turmeric text-ink') : 'bg-paper text-ink'
                  }`}
                >
                  <span className="font-wide text-[min(6vw,2.4rem)] font-bold tnum">{n}</span>
                </div>
                {calling && (
                  <motion.span
                    aria-hidden="true"
                    className={`absolute inset-0 rounded-[26%] border-4 ${call?.urgent ? 'border-kumkum' : 'border-turmeric'}`}
                    initial={{ scale: 1, opacity: 0.9 }}
                    animate={{ scale: 1.7, opacity: 0 }}
                    transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
                  />
                )}
              </motion.div>
            );
          })}
        </div>
      </Parallax>

      {/* The calls, as they will appear on the floor view */}
      <div className="absolute inset-x-0 bottom-[30vh] z-20 flex flex-wrap justify-center gap-3 px-6">
        {Object.entries(CALLS).map(([n, c], i) => (
          <motion.p
            key={n}
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 font-bold shadow-lift ${c.urgent ? 'bg-kumkum text-paper' : 'bg-ink text-steel'}`}
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={
              beat === 'leave'
                ? { opacity: 0, y: '-60vh', scale: 0.8 }
                : reached('call')
                  ? { opacity: 1, y: 0, scale: 1 }
                  : { opacity: 0, y: 24, scale: 0.9 }
            }
            transition={beat === 'leave' ? { duration: 0.55, ease: [0.7, 0, 0.84, 0], delay: i * 0.06 } : { type: 'spring', stiffness: 320, damping: 22, delay: 0.15 + i * 0.18 }}
          >
            <c.Icon className="h-5 w-5" aria-hidden="true" />
            {c.text}
          </motion.p>
        ))}
      </div>

      <Parallax pointer={pointer} depth={8} className="absolute inset-x-0 bottom-[11vh] z-10 px-6 text-center">
        <h2 className="font-wide text-[clamp(2.2rem,5.4vw,4.6rem)] leading-[0.98] font-bold tracking-[-0.03em] text-ink">
          {['Every table.', 'One screen.'].map((line, i) => (
            <motion.span
              key={line}
              className="inline-block pr-[0.3em]"
              initial={{ clipPath: 'inset(0 100% 0 0)' }}
              animate={reached('title') && !leaving ? { clipPath: 'inset(0 0% 0 0)' } : { clipPath: 'inset(0 100% 0 0)' }}
              transition={{ duration: 0.6, ease: [0.45, 0, 0.2, 1], delay: leaving ? 0 : i * 0.4 }}
            >
              {line}
            </motion.span>
          ))}
        </h2>
        <motion.p
          className="mt-3 text-[clamp(1rem,1.6vw,1.25rem)] text-ink-2"
          initial={{ opacity: 0, y: 8 }}
          animate={reached('title') && !leaving ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ delay: leaving ? 0 : 0.8 }}
        >
          The AI takes the orders. Tables call here when they need a person.
        </motion.p>
      </Parallax>

      <SkipButton onSkip={skip} hidden={leaving} tone="light" />
    </motion.div>
  );
}
