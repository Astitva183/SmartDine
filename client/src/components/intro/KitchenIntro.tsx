import { useState } from 'react';
import { motion } from 'motion/react';
import { Grain, Parallax, SkipButton, Spotlight, useBeats, usePointerSprings, useSkipKeys, type IntroProps } from './introKit';

/**
 * Kitchen intro: the chalkboard wall at the pass. A steel rail slides in, tickets drop onto
 * it and swing to rest, chalk writes the promise, and the first ticket gets stamped ready.
 * The tickets then run off down the rail into the real kitchen display.
 */

interface IntroTicket {
  table: number;
  age: string;
  lines: { qty: number; name: string; tag?: 'NEW' }[];
  alert?: string;
}

const TICKETS: IntroTicket[] = [
  { table: 4, age: '0:12', lines: [{ qty: 1, name: 'Masala Dosa' }, { qty: 1, name: 'Filter Coffee' }], alert: 'NO ONION' },
  { table: 7, age: '0:05', lines: [{ qty: 2, name: 'Idli' }, { qty: 2, name: 'Chai' }], alert: 'LESS SUGAR' },
  { table: 2, age: '0:01', lines: [{ qty: 3, name: 'Medu Vada', tag: 'NEW' }, { qty: 1, name: 'Kesari Bath' }] },
];

/** Steam columns rising off the line, each at its own depth */
const STEAM = [
  { x: '8%', size: 260, depth: 20, d: 7.5, delay: 0 },
  { x: '26%', size: 200, depth: 34, d: 6.2, delay: 1.4 },
  { x: '48%', size: 300, depth: 14, d: 8.4, delay: 0.6 },
  { x: '68%', size: 220, depth: 40, d: 6.8, delay: 2.1 },
  { x: '86%', size: 280, depth: 24, d: 7.9, delay: 1 },
];

const DUST = Array.from({ length: 34 }, (_, i) => ({
  x: `${(i * 37) % 100}%`,
  y: `${(i * 61) % 100}%`,
  s: 1 + ((i * 7) % 3),
  depth: 8 + ((i * 13) % 40),
  d: 5 + (i % 6),
}));

type Beat = 'enter' | 'rail' | 'drop' | 'chalk' | 'ready' | 'leave' | 'skip';
const ORDER: Beat[] = ['enter', 'rail', 'drop', 'chalk', 'ready', 'leave'];

export function KitchenIntro({ onDone }: IntroProps) {
  const pointer = usePointerSprings();
  const [beat, setBeat] = useState<Beat>('enter');
  const reached = (b: Beat) => beat !== 'skip' && ORDER.indexOf(beat) >= ORDER.indexOf(b);

  useBeats<Beat>(
    [
      [150, 'rail'],
      [700, 'drop'],
      [1900, 'chalk'],
      [3000, 'ready'],
      [3900, 'leave'],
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
      aria-label="Kitchen display intro. Press Escape to skip."
      initial={{ opacity: 1 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: beat === 'skip' ? 0.3 : 0.5, delay: beat === 'leave' ? 0.55 : 0 }}
      onAnimationComplete={() => {
        if (leaving) onDone();
      }}
    >
      {/* Chalkboard wall */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ background: 'radial-gradient(120% 90% at 50% 30%, #2E5240 0%, #1F3A2F 45%, #13261D 78%, #0A1510 100%)' }}
      />
      {/* Old chalk smudges */}
      <div aria-hidden="true" className="absolute top-[58%] left-[10%] h-40 w-[40vw] rounded-full bg-chalk/[0.035] blur-3xl" />
      <div aria-hidden="true" className="absolute top-[12%] right-[6%] h-32 w-[30vw] rounded-full bg-chalk/[0.03] blur-3xl" />

      {/* Heat lamp: a warm pool of light follows the cursor */}
      <Spotlight pointer={pointer} color="rgba(255,186,80,0.2)" size={480} />

      {STEAM.map((s, i) => (
        <Parallax key={i} pointer={pointer} depth={s.depth} className="pointer-events-none absolute bottom-0" style={{ left: s.x }}>
          <motion.span
            aria-hidden="true"
            className="block rounded-full bg-chalk blur-[42px]"
            style={{ width: s.size, height: s.size, marginLeft: -s.size / 2 }}
            initial={{ y: 200, opacity: 0, scale: 0.6 }}
            animate={{ y: [200, -window.innerHeight * 0.9], opacity: [0, 0.09, 0], scale: [0.6, 1.5] }}
            transition={{ duration: s.d, repeat: Infinity, delay: s.delay, ease: 'easeOut' }}
          />
        </Parallax>
      ))}

      {DUST.map((p, i) => (
        <Parallax key={i} pointer={pointer} depth={p.depth} className="pointer-events-none absolute" style={{ left: p.x, top: p.y }}>
          <motion.span
            aria-hidden="true"
            className="block rounded-full bg-chalk"
            style={{ width: p.s, height: p.s }}
            animate={{ opacity: [0.08, 0.4, 0.08], y: [0, -18, 0] }}
            transition={{ duration: p.d, repeat: Infinity, ease: 'easeInOut', delay: (i % 5) * 0.3 }}
          />
        </Parallax>
      ))}
      <Grain opacity={0.2} />

      {/* Wordmark */}
      <motion.div
        className="absolute top-[4vh] left-[5vw] z-10"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: leaving ? 0 : 1, x: 0 }}
        transition={{ duration: 0.45 }}
      >
        <p lang="kn" className="font-kannada text-[1.45rem] leading-none font-bold text-turmeric">ನಮ್ಮ ದರ್ಶಿನಿ</p>
        <p className="mt-1 font-semibold text-chalk-muted">Kitchen</p>
      </motion.div>

      {/* The rail and its tickets */}
      <Parallax pointer={pointer} depth={-10} className="absolute inset-x-0 top-[17vh] z-10">
        <motion.div
          className="relative mx-auto h-[14px] w-[92vw] rounded-full bg-gradient-to-b from-[#E4E8E5] via-[#A8B2AC] to-[#6E7A73] shadow-[0_8px_18px_-6px_rgba(0,0,0,0.7)]"
          initial={{ x: '-110vw' }}
          animate={{ x: reached('rail') || beat === 'skip' ? 0 : '-110vw' }}
          transition={{ type: 'spring', stiffness: 90, damping: 18 }}
        />

        <div className="mx-auto -mt-[7px] flex w-[92vw] justify-center gap-[3vw]">
          {TICKETS.map((t, i) => {
            const hung = reached('drop');
            const stamped = i === 0 && reached('ready');
            return (
              <motion.div
                key={t.table}
                className={`relative origin-top ${i === 2 ? 'hidden sm:block' : ''}`}
                initial={{ y: -340, rotate: -16, opacity: 0 }}
                animate={
                  beat === 'leave'
                    ? { x: '120vw', y: 0, rotate: 6, opacity: 1 }
                    : hung || beat === 'skip'
                      ? { y: 0, rotate: [-16, 9, -5, 2.5, 0], opacity: 1 }
                      : { y: -340, rotate: -16, opacity: 0 }
                }
                transition={
                  beat === 'leave'
                    ? { duration: 0.7, ease: [0.7, 0, 0.84, 0], delay: (2 - i) * 0.08 }
                    : {
                        y: { type: 'spring', stiffness: 170, damping: 15, delay: i * 0.3 },
                        rotate: { duration: 1.2, ease: 'easeOut', delay: i * 0.3 },
                        opacity: { duration: 0.15, delay: i * 0.3 },
                      }
                }
              >
                {/* Clip on the rail */}
                <span className="absolute -top-1 left-1/2 z-10 h-4 w-9 -translate-x-1/2 rounded-b-md bg-[#2B3A33] shadow" />
                <div className="perforated w-[min(40vw,212px)] bg-paper px-4 pt-5 pb-6 text-ink shadow-[0_24px_40px_-18px_rgba(0,0,0,0.8)]">
                  <div className="flex items-baseline justify-between">
                    <p className="font-wide text-[2rem] leading-none font-bold">T{t.table}</p>
                    <p className="font-semibold text-ink-3 tnum">{t.age}</p>
                  </div>
                  <div className="my-2 border-t-2 border-dashed border-ink/25" />
                  <ul className="space-y-1.5">
                    {t.lines.map((l, k) => (
                      <motion.li
                        key={l.name}
                        className="flex items-baseline gap-2 text-[1.02rem] font-bold"
                        initial={{ opacity: 0, x: -8 }}
                        animate={hung ? { opacity: 1, x: 0 } : { opacity: 0, x: -8 }}
                        transition={{ delay: 0.45 + i * 0.3 + k * 0.12, duration: 0.3 }}
                      >
                        <span className="tnum">{l.qty}×</span>
                        <span className="truncate">{l.name}</span>
                        {l.tag && <span className="ml-auto border-2 border-ink px-1 text-[0.65rem] leading-tight">{l.tag}</span>}
                      </motion.li>
                    ))}
                  </ul>
                  {t.alert && (
                    <motion.p
                      className="mt-2.5 inline-block bg-ink px-2 py-0.5 text-[0.8rem] font-bold tracking-wide text-paper"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={hung ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }}
                      transition={{ delay: 0.75 + i * 0.3, type: 'spring', stiffness: 400, damping: 18 }}
                    >
                      !! {t.alert}
                    </motion.p>
                  )}

                </div>
                  {/* Ready stamp */}
                  {stamped && (
                    <>
                      <motion.span
                        aria-hidden="true"
                        className="absolute top-1/2 left-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-leaf"
                        initial={{ scale: 0.4, opacity: 0.8 }}
                        animate={{ scale: 2.4, opacity: 0 }}
                        transition={{ duration: 0.7, ease: 'easeOut', delay: 0.12 }}
                      />
                      <motion.span
                        className="absolute top-[42%] left-1/2 -translate-x-1/2 rounded-md border-[3px] border-leaf px-3 py-1 font-wide text-[1.5rem] font-bold text-leaf"
                        initial={{ scale: 2.6, rotate: -4, opacity: 0 }}
                        animate={{ scale: 1, rotate: -14, opacity: 0.92 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                      >
                        READY
                      </motion.span>
                    </>
                  )}
              </motion.div>
            );
          })}
        </div>
      </Parallax>

      {/* Chalk promise */}
      <Parallax pointer={pointer} depth={8} className="absolute inset-x-0 bottom-[16vh] z-10 px-6 text-center">
        <h2 className="font-wide text-[clamp(2.4rem,6vw,5.4rem)] leading-[0.98] font-bold tracking-[-0.03em] text-chalk [text-shadow:0_0_1px_rgba(238,242,234,0.9),0_0_18px_rgba(238,242,234,0.25)]">
          {['Tickets in.', 'Plates out.'].map((line, i) => (
            <motion.span
              key={line}
              className="block"
              initial={{ clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }}
              animate={
                reached('chalk')
                  ? { clipPath: 'inset(0 0% 0 0)', opacity: leaving ? 0 : 1 }
                  : { clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }
              }
              transition={{ duration: 0.65, ease: [0.45, 0, 0.2, 1], delay: leaving ? 0 : i * 0.5 }}
            >
              {line}
            </motion.span>
          ))}
        </h2>
        <motion.p
          className="mt-4 text-[clamp(1rem,1.6vw,1.25rem)] text-chalk-muted"
          initial={{ opacity: 0, y: 8 }}
          animate={reached('chalk') && !leaving ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ delay: leaving ? 0 : 1.05 }}
        >
          Every allergy printed in black, every change marked, the moment the waiter says it.
        </motion.p>
      </Parallax>

      <SkipButton onSkip={skip} hidden={leaving} tone="dark" />
    </motion.div>
  );
}
