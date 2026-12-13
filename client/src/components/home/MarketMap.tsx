import { useMemo, useRef } from 'react';
import { motion, useInView } from 'motion/react';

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

