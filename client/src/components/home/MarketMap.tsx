import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';

/** Dotted world map of voice-ordering launches, with SmartDine's pin in Bengaluru. */
const LAND = '18r.gsbfk0.3k.yyku8|17z.c7tda8.1l3.hqt8u8|9d4he.hmftog.1vffj.hra0e8|9fm70f.gc8o3k.jy4tb.hra0hr|9zldr.gkw76o.11gh6n.hra0hq|jz6ri.tzu2o.4atpfj.hra0d8|1acqm.107j0i.34dfjz.hr9u80|cn3.9yywoy.oyzgf.hr9bcw|6bj.gn0ef9.hra0hr.hr9xfk|1kv.hos45d.hra0hr.hr9xc0|1kv.hos45d.hqvvnj.hr9r0g|1kv.hma7t1.fi6y2n.hr9edc|1kv.h7atqf.i3ocf.hqvytc|1kv.h7atqf.npy4f.hr1reo|sf.gnbmyr.fjivpb.hqolc0|e7.fjd9fr.hb7ain.hr06io|3g.27wr2n.hr47wf.hqyry8|1o.v.hr9uyn.hqnjeo|o.13ydjz.hr76nz.8t53wg|s.90msyn.hr5r98.8gnm68|7.8vn0an.hr8it4.8lyneo|0.dbgif3.hr9nvc.1xx5og|0.4xx9nj.hr9u6w.9zlds|0.13bwgf.hr9u68.5m9s|0.13vkec.4ft5hc.29s6bk|0.13vke8.27w1s0.1wo7i8|0.27w1s0.27vchs.o1z40|0.27wkqo.13vke8.jzsw0|0.27wnwg.13vke8.7i03k|0.13yadc.13vke8.0|0.jz0g0.13x5a8.270g|0.9zf28.13w3cw.b0n4|0.4zmdc.13t3wg.mfi8|0.4zg1s.jumf4.2hvk0|0.9y6tc.jny80.2hvy8|0.9y6tc.jny80.2hvy8|0.9ws8w.9d4ao.18xs0|0.9tz40.4zsow.msxs|0.jny80.0.5j6|0.iq8lc.0.2|0.7hp1c.0.4|0.hhaf4.0.8|0.eze2o.0.0|0.eze2o.0.0|0.0.0.0|0.0.0.0';
const CELL = 10;
const px = (lon: number) => ((lon + 180) / 3) * CELL;
const py = (lat: number) => ((78 - lat) / 3) * CELL;
function landPath(): string {
  let d = '';
  LAND.split('|').forEach((row, r) => {
    const bits = row.split('.').map((c) => parseInt(c, 36).toString(2).padStart(30, '0')).join('');
    for (let c = 0; c < bits.length; c++) if (bits[c] === '1') d += `M${c * CELL + 5} ${r * CELL + 5}h.01`;
  });
  return d;
}

/** Selected public announcements (not exhaustive). Dots mark each company's home region, approximately. */
const PINS = [
  { id: 'in', lat: 12.97, lon: 77.59 },
  { id: 'sq', lat: 37.77, lon: -122.42 },
  { id: 'to', lat: 42.36, lon: -71.06 },
  { id: 'gp', lat: 33.75, lon: -84.39 },
  { id: 'ol', lat: 40.71, lon: -74.0 },
];
export const MOVES = [
  { pin: 'in', who: 'Swiggy × Sarvam', where: 'India', when: 'Mar 2026', hot: true, what: 'Voice-led ordering across food, Instamart and Dineout, in 11 Indian languages including Kannada.' },
  { pin: 'in', who: 'DineOpen', where: 'India', when: '2026', hot: false, what: 'Voice orders in Hindi, Kannada and more flow straight to the kitchen display as KOTs.' },
  { pin: 'sq', who: 'Square', where: 'USA', when: 'Oct 2025 to Oct 2026', hot: false, what: 'AI voice ordering for phone calls, then a voice-ordering kiosk to ease rush-hour pressure.' },
  { pin: 'to', who: 'Toast', where: 'USA', when: '2026', hot: false, what: 'Phone voice ordering with SoundHound, plus drive-thru voice integrations. More partners are due this year.' },
  { pin: 'gp', who: 'Global Payments', where: 'USA', when: 'AI POS', hot: false, what: 'Staff-side voice ordering that builds the order in the background, even in noisy rooms.' },
  { pin: 'ol', who: 'Olo', where: 'USA', when: 'May 2026', hot: false, what: 'Added AI-based voice ordering.' },
];

export function WorldMap({ active }: { active: string | null }) {
  const d = useMemo(landPath, []);
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  return (
    <svg ref={ref} viewBox="0 0 1200 460" className="w-full" role="img" aria-label="Dotted world map showing voice-ordering launches in India and the United States">
      <motion.path d={d} fill="none" stroke="#3B5C4B" strokeWidth={6} strokeLinecap="round" initial={{ opacity: 0 }} animate={inView ? { opacity: 1 } : {}} transition={{ duration: 1.2 }} />
      {PINS.map((p, i) => {
        const x = px(p.lon);
        const y = py(p.lat);
        const on = active === p.id || p.id === 'in';
        return (
          <g key={p.id}>
            <motion.circle cx={x} cy={y} r={6} fill="none" stroke="#F4B400" strokeWidth={2} initial={{ opacity: 0 }} animate={inView ? { r: [6, 36], opacity: [0.9, 0] } : {}} transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.5, ease: 'easeOut' }} />
            <circle cx={x} cy={y} r={p.id === 'in' ? 9 : 6} fill={on ? '#F4B400' : '#EEF2EA'} />
          </g>
        );
      })}
      <text x={px(77.59) - 16} y={py(12.97) + 40} textAnchor="end" fontSize="22" fontWeight="700" fill="#F4B400">SmartDine, Bengaluru</text>
    </svg>
  );
}

/**
 * The map with a scrolling row of who is already doing voice ordering. Scrolling (or
 * hovering) a card lights its pin on the map. Selected public announcements, not exhaustive.
 */
export function VoiceMoves() {
  const [active, setActive] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const rail = useRef<HTMLDivElement>(null);

  // The card most in view along the rail lights its company's pin
  useEffect(() => {
    const root = rail.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (seen) setActive((seen.target as HTMLElement).dataset.pin ?? null);
      },
      { root, threshold: [0.6, 0.9] }
    );
    root.querySelectorAll('[data-pin]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const nudge = (dir: 1 | -1) => rail.current?.scrollBy({ left: dir * 360, behavior: reduce ? 'auto' : 'smooth' });

  return (
    <div className="mt-12">
      <div className="rounded-[32px] bg-chalk-board-2/90 p-4 ring-1 ring-chalk-line backdrop-blur-sm sm:p-6">
        <WorldMap active={active} />
      </div>

      <div className="mt-8 flex items-center justify-between gap-4">
        <p className="text-sm font-semibold tracking-[0.14em] text-page-muted uppercase">Who is already ordering by voice</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => nudge(-1)} aria-label="Scroll back" className="h-10 w-10 rounded-full text-lg font-bold ring-1 ring-page hover:bg-page-soft">←</button>
          <button type="button" onClick={() => nudge(1)} aria-label="Scroll on" className="h-10 w-10 rounded-full text-lg font-bold ring-1 ring-page hover:bg-page-soft">→</button>
        </div>
      </div>

      <div
        ref={rail}
        className="-mx-6 mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-6 pb-4 sm:-mx-10 sm:px-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Voice ordering launches"
      >
        {MOVES.map((m, i) => (
          <motion.article
            key={m.who}
            data-pin={m.pin}
            tabIndex={0}
            onMouseEnter={() => setActive(m.pin)}
            onFocus={() => setActive(m.pin)}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            className={`shrink-0 snap-start rounded-[24px] p-6 ring-1 ${m.hot ? 'w-[min(30rem,85vw)] bg-turmeric text-ink ring-turmeric-deep' : 'w-[min(21rem,78vw)] bg-page-soft ring-page'}`}
          >
            <p className={`text-xs font-bold tracking-widest uppercase ${m.hot ? 'text-ink-2' : 'text-page-muted'}`}>
              {m.where} · {m.when}
            </p>
            <h3 className="font-wide mt-1 text-2xl font-bold">{m.who}</h3>
            <p className={`mt-2 text-lg leading-snug ${m.hot ? '' : 'text-page-muted'}`}>{m.what}</p>
            {m.hot && <p className="mt-3 text-lg font-semibold">SmartDine runs on Sarvam speech recognition too, at the table, in six languages.</p>}
          </motion.article>
        ))}
      </div>

      <p className="mt-4 text-sm text-page-muted">
        Selected public announcements, not exhaustive. Dots mark each company’s home region, approximately. Sources: press coverage and company releases (Swiggy/Sarvam, Square, Toast, Global Payments, Olo, DineOpen).
      </p>
    </div>
  );
}
