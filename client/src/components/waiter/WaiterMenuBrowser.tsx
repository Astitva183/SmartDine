import { useMemo, useState } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { WaiterOrderLine } from '../../types/waiter';
import { ScrollPop, TypewriterText } from '../ui/MotionPrimitives';
import { DishPhoto } from '../ui/DishPhoto';

interface WaiterMenuBrowserProps {
  menu: MenuItem[];
  orderLines: WaiterOrderLine[];
  onAddDish: (item: MenuItem) => void;
  onDecrementDish: (item: MenuItem) => void;
}

export function WaiterMenuBrowser({ menu, orderLines, onAddDish, onDecrementDish }: WaiterMenuBrowserProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const list = ['All'];
    for (const item of menu) if (!list.includes(item.category)) list.push(item.category);
    return list;
  }, [menu]);

  const quantityByMenuId = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of orderLines) {
      if (line.itemStatus === 'removed') continue;
      map.set(line.menuItemId, (map.get(line.menuItemId) ?? 0) + line.quantity);
    }
    return map;
  }, [orderLines]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
    const groups = new Map<string, MenuItem[]>();
    for (const item of filtered) {
      const list = groups.get(item.category) ?? [];
      list.push(item);
      groups.set(item.category, list);
    }
    return Array.from(groups.entries());
  }, [menu, query, selectedCategory]);

  return (
    <section aria-label="Menu catalog quick add" className="space-y-3">
      <label className="relative block">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-ink-3"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: dosa, kaapi, BBB…"
          aria-label="Search menu dishes"
          className="min-h-12 w-full rounded-2xl bg-paper pr-4 pl-12 text-[1.05rem] text-ink ring-1 ring-inset ring-steel-3 placeholder:text-ink-3 focus:ring-2 focus:ring-ink focus:outline-none"
        />
      </label>

      <div
        role="tablist"
        aria-label="Filter dishes by category"
        className="no-scrollbar -mx-5 flex items-center gap-1 overflow-x-auto px-5"
      >
        {categories.map((cat) => {
          const active = cat === selectedCategory;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`relative min-h-10 shrink-0 rounded-full px-4 font-medium transition-colors ${
                active ? 'text-steel' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sd-menu-category"
                  transition={SD_MOTION.spring}
                  className="glass-pill-ink absolute inset-0 rounded-full"
                  aria-hidden="true"
                />
              )}
              <span className="relative">{cat}</span>
            </button>
          );
        })}
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-steel-3 p-8 text-center">
          <p className="text-lg font-semibold text-ink">No dish matches &ldquo;{query}&rdquo;</p>
          <p className="mt-1 text-ink-2">Try the Kannada or short name, like kaapi or BBB.</p>
        </div>
      ) : (
        grouped.map(([category, items], catIdx) => (
          <ScrollPop key={category} delay={Math.min(catIdx * 0.04, 0.16)} yOffset={22} initialScale={0.95}>
            <h3 className="font-wide px-1 pt-2 pb-1.5 text-[1.05rem] font-bold text-ink">
              <TypewriterText text={category} triggerOnView speedMs={24} cursorClassName="bg-turmeric" />
            </h3>
            <ul className="glass-paper divide-y divide-steel-2 overflow-hidden rounded-[20px] ring-1 ring-steel-3">
              {items.map((item) => {
                const countInOrder = quantityByMenuId.get(item.id) ?? 0;
                return (
                  <li
                    key={item.id}
                    className={`flex items-center gap-3 px-4 py-3 ${!item.available ? 'bg-steel/60' : ''}`}
                  >
                    <DishPhoto menuItemId={item.id} name={item.name} size="sm" muted={!item.available} />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[1.12rem] leading-tight font-semibold ${
                          item.available ? 'text-ink' : 'text-ink-3 line-through'
                        }`}
                      >
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-ink-3">
                        <span className="tnum">
                          {SMARTDINE_CONFIG.currencySymbol}
                          {item.price}
                        </span>
                        {item.contains.length > 0 && (
                          <span className="ml-2 text-sm">has {item.contains.join(', ')}</span>
                        )}
                      </p>
                      {countInOrder > 0 && item.available && (
                        <motion.p
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          className="mt-0.5 text-sm font-semibold text-leaf"
                        >
                          {countInOrder} in order
                        </motion.p>
                      )}
                    </div>

                    {!item.available ? (
                      <span className="shrink-0 text-sm font-semibold text-kumkum">Unavailable</span>
                    ) : (
                      <motion.div
                        layout
                        transition={SD_MOTION.spring}
                        className={`flex shrink-0 items-center rounded-full ${
                          countInOrder > 0 ? 'bg-ink p-1' : ''
                        }`}
                      >
                        <AnimatePresence initial={false} mode="popLayout">
                          {countInOrder > 0 && (
                            <motion.button
                              key="minus"
                              type="button"
                              initial={{ opacity: 0, scale: 0.5 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.5 }}
                              whileTap={{ scale: 0.85 }}
                              onClick={() => onDecrementDish(item)}
                              aria-label={`Remove one ${item.name}`}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-steel hover:bg-white/10"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </motion.button>
                          )}
                          {countInOrder > 0 && (
                            <motion.span
                              key={`count-${countInOrder}`}
                              initial={{ y: 10, opacity: 0 }}
                              animate={{ y: 0, opacity: 1 }}
                              exit={{ y: -10, opacity: 0 }}
                              transition={SD_MOTION.spring}
                              className="font-wide w-7 text-center text-lg font-bold tnum text-steel"
                            >
                              {countInOrder}
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <motion.button
                          layout
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          transition={SD_MOTION.spring}
                          onClick={() => onAddDish(item)}
                          aria-label={
                            countInOrder > 0 ? `Add one more ${item.name}` : `Add ${item.name} to order`
                          }
                          className={`inline-flex items-center justify-center gap-1.5 rounded-full font-semibold ${
                            countInOrder > 0
                              ? 'h-10 w-10 bg-turmeric text-ink'
                              : 'min-h-11 bg-steel px-4 text-ink ring-1 ring-inset ring-steel-3 hover:bg-turmeric hover:ring-turmeric'
                          }`}
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          {countInOrder === 0 && <span>Add</span>}
                        </motion.button>
                      </motion.div>
                    )}
                  </li>
                );
              })}
            </ul>
          </ScrollPop>
        ))
      )}
    </section>
  );
}
