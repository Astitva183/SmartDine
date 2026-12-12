import { useMemo, useState } from 'react';
import { Ban, Minus, Plus, Search, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { WaiterOrderLine } from '../../types/waiter';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

interface WaiterMenuBrowserProps {
  menu: MenuItem[];
  orderLines: WaiterOrderLine[];
  onAddDish: (item: MenuItem) => void;
  onDecrementDish: (item: MenuItem) => void;
}

export function WaiterMenuBrowser({
  menu,
  orderLines,
  onAddDish,
  onDecrementDish,
}: WaiterMenuBrowserProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list = ['All'];
    for (const item of menu) {
      if (!seen.has(item.category)) {
        seen.add(item.category);
        list.push(item.category);
      }
    }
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [menu, query, selectedCategory]);

  return (
    <section aria-label="Menu catalog quick add" className="space-y-3">
      {/* Search input */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#5E5A50]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dishes or aliases (e.g. BBB, dosa, kaapi)…"
          aria-label="Search menu dishes"
          className="min-h-11 w-full rounded-xl border border-[#D8CFC0] bg-[#FDFBF7] pr-3 pl-10 text-sm font-medium text-[#24231F] placeholder:text-[#5E5A50] focus:border-[#D97745] focus:outline-none"
        />
      </div>

      {/* Category Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter dishes by category"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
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
              className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                active
                  ? 'border-[#24231F] bg-[#24231F] text-[#F5F0E7]'
                  : 'border-[#D8CFC0] bg-[#FDFBF7] text-[#24231F] hover:bg-[#EDE5D8]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Dish Cards */}
      {filtered.length === 0 ? (
        <Card surface="light" className="border-dashed p-6 text-center">
          <p className="sd-heading text-sm font-extrabold text-[#24231F]">No matching dishes</p>
          <p className="mt-1 text-xs text-[#5E5A50]">Try another search term or switch category.</p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const countInOrder = quantityByMenuId.get(item.id) ?? 0;

            return (
              <Card
                key={item.id}
                surface="light"
                className={`p-3.5 transition-colors ${
                  !item.available ? 'border-[#E6C7C6] bg-[#F9E8E8]/45 opacity-80' : ''
                }`}
              >
                <div className="grid grid-cols-[1fr_auto] items-center gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="sd-heading text-base font-extrabold text-[#24231F]">
                        {item.name}
                      </h3>
                      {!item.available && (
                        <Badge surface="light" tone="brick" className="px-2 py-0.5 text-[10px]">
                          <Ban className="h-3 w-3" aria-hidden="true" />
                          <span>Out</span>
                        </Badge>
                      )}
                      {countInOrder > 0 && item.available && (
                        <Badge surface="light" tone="sage" className="px-2 py-0.5 text-[10px]">
                          <span>{countInOrder} in order</span>
                        </Badge>
                      )}
                    </div>

                    <p className="mt-0.5 text-xs font-semibold text-[#5E5A50] tabular-nums">
                      {SMARTDINE_CONFIG.currencySymbol}
                      {item.price} · {item.category}
                    </p>

                    {item.contains.length > 0 && (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#5E5A50]">
                        <ShieldAlert className="h-3 w-3 text-[#B94A48]" aria-hidden="true" />
                        <span>Contains: {item.contains.join(', ')}</span>
                      </p>
                    )}
                  </div>

                  {/* Quick Add / Stepper */}
                  {!item.available ? (
                    <span className="inline-flex min-h-11 items-center rounded-xl border border-[#E6C7C6] bg-[#F9E8E8] px-3 text-xs font-bold text-[#7D2B29]">
                      Unavailable
                    </span>
                  ) : countInOrder > 0 ? (
                    <div className="flex items-center gap-1 rounded-xl border border-[#E2DACD] bg-[#F5F0E7] p-1">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SD_MOTION.micro}
                        onClick={() => onDecrementDish(item)}
                        aria-label={`Remove one ${item.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#FDFBF7] text-[#24231F] shadow-2xs hover:bg-[#EDE5D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </motion.button>
                      <span className="sd-heading min-w-7 text-center text-base font-extrabold tabular-nums text-[#24231F]">
                        {countInOrder}
                      </span>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        transition={SD_MOTION.micro}
                        onClick={() => onAddDish(item)}
                        aria-label={`Add one more ${item.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#D97745] text-[#24231F] shadow-2xs hover:bg-[#C46433] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </motion.button>
                    </div>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={SD_MOTION.micro}
                      onClick={() => onAddDish(item)}
                      aria-label={`Add ${item.name} to order`}
                      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#D97745] bg-[#F7E8DF] px-4 text-xs font-extrabold text-[#5C2B12] transition-colors hover:bg-[#D97745] hover:text-[#24231F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Add</span>
                    </motion.button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
