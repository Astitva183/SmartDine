import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import { ScrollPop, TypewriterText } from '../ui/MotionPrimitives';

interface ChefMenuTabProps {
  menu: MenuItem[];
  busyMenuIds?: Set<string>;
  onToggleAvailability: (menuItemId: string) => void;
}

/** The darshini chalkboard: dishes by category, price on a dotted leader, a switch to take a dish off. */
export function ChefMenuTab({ menu, busyMenuIds, onToggleAvailability }: ChefMenuTabProps) {
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, { title: string; items: MenuItem[] }>();
    for (const item of menu) {
      const matches =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.aliases.some((alias) => alias.toLowerCase().includes(q));
      if (!matches) continue;
      const key = item.category.trim().toLowerCase().replace(/s$/, '');
      const title = item.category.replace(/^\w/, (c) => c.toUpperCase());
      const g = groups.get(key) ?? { title, items: [] };
      if (/s$/i.test(item.category)) g.title = title;
      g.items.push(item);
      groups.set(key, g);
    }
    return Array.from(groups.values()).map((g) => [g.title, g.items] as [string, MenuItem[]]);
  }, [menu, query]);

  const offCount = menu.filter((m) => !m.available).length;
  const shownCount = grouped.reduce((n, [, items]) => n + items.length, 0);

  return (
    <section aria-label="Kitchen menu availability" className="mx-auto max-w-[1680px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-wide text-[1.75rem] leading-tight font-bold text-chalk">
            <TypewriterText text="What we're serving" triggerOnView speedMs={25} cursorClassName="bg-turmeric" />
          </h2>
          <p className="mt-1 text-chalk-muted">
            {offCount === 0
              ? 'Every dish is on. Switch one off and waiters see it at once.'
              : `${offCount} ${offCount === 1 ? 'dish is' : 'dishes are'} off. Waiters can't add them.`}
          </p>
        </div>
        <label className="relative block w-full max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-chalk-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a dish"
            aria-label="Search menu items"
            className="min-h-12 w-full rounded-2xl bg-black/20 pr-4 pl-12 text-lg text-chalk ring-1 ring-inset ring-chalk-line placeholder:text-chalk-muted/70 focus:ring-2 focus:ring-turmeric focus:outline-none"
          />
        </label>
      </div>

      {query && (
        <p className="mt-3 text-chalk-muted tnum">
          {shownCount} of {menu.length} dishes
        </p>
      )}

      <div className="mt-8 columns-1 gap-12 md:columns-2 2xl:columns-3">
        {grouped.map(([category, items], catIdx) => (
          <ScrollPop
            key={category}
            delay={Math.min(catIdx * 0.05, 0.2)}
            yOffset={24}
            initialScale={0.95}
            className="mb-10 break-inside-avoid rounded-[26px] border border-chalk-line/55 bg-black/20 p-6 backdrop-blur-sm"
          >
            <h3 className="font-wide border-b-2 border-chalk/30 pb-2 text-2xl font-bold text-turmeric">
              <TypewriterText text={category} triggerOnView speedMs={26} cursorClassName="bg-chalk" />
            </h3>
            <ul>
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span
                        className={`relative text-xl font-semibold transition-colors ${
                          item.available ? 'text-chalk' : 'text-chalk-muted/70'
                        }`}
                      >
                        {item.name}
                        {/* Chalk strike drawn across a dish that's off */}
                        <motion.span
                          aria-hidden="true"
                          initial={false}
                          animate={{ scaleX: item.available ? 0 : 1 }}
                          transition={SD_MOTION.card}
                          style={{ originX: 0 }}
                          className="absolute top-1/2 -right-1 -left-1 h-[3px] -rotate-2 rounded-full bg-kumkum"
                        />
                      </span>
                      <span
                        className="mb-1 min-w-6 flex-1 border-b-2 border-dotted border-chalk/25"
                        aria-hidden="true"
                      />
                      <span className="tnum text-xl text-chalk-muted">
                        {SMARTDINE_CONFIG.currencySymbol}
                        {item.price}
                      </span>
                    </div>
                    {item.contains.length > 0 && (
                      <p className="text-sm text-chalk-muted/80">has {item.contains.join(', ')}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.available}
                    aria-label={`Toggle ${item.name} availability`}
                    disabled={Boolean(busyMenuIds?.has(item.id))}
                    onClick={() => onToggleAvailability(item.id)}
                    className={`relative inline-flex h-11 w-[76px] shrink-0 items-center rounded-full p-1 transition-colors duration-300 disabled:opacity-55 ${
                      item.available ? 'bg-leaf' : 'bg-black/30 ring-1 ring-inset ring-chalk-line'
                    }`}
                  >
                    <span
                      className={`absolute text-xs font-semibold ${
                        item.available ? 'left-3 text-white/85' : 'right-3 text-chalk-muted'
                      }`}
                      aria-hidden="true"
                    >
                      {item.available ? 'On' : 'Off'}
                    </span>
                    <motion.span
                      layout
                      transition={SD_MOTION.spring}
                      className={`relative z-10 h-9 w-9 rounded-full bg-chalk shadow-[0_2px_6px_rgba(0,0,0,0.35)] ${
                        item.available ? 'ml-auto' : ''
                      }`}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </ScrollPop>
        ))}
      </div>

      {grouped.length === 0 && (
        <p className="mt-8 text-lg text-chalk-muted">No dish matches &ldquo;{query}&rdquo;.</p>
      )}
    </section>
  );
}
