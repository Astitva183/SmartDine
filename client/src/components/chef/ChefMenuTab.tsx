import { useMemo, useState } from 'react';
import { CheckCircle2, Search, XCircle } from 'lucide-react';
import { SMARTDINE_CONFIG, type MenuItem } from '@smartdine/shared';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

interface ChefMenuTabProps {
  menu: MenuItem[];
  onToggleAvailability: (menuItemId: string) => void;
}

export function ChefMenuTab({ menu, onToggleAvailability }: ChefMenuTabProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.aliases.some((alias) => alias.toLowerCase().includes(q))
    );
  }, [menu, query]);

  return (
    <section aria-label="Kitchen menu availability" className="mx-auto max-w-[1600px] space-y-5">
      {/* Search bar + count */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative min-w-[280px] flex-1 max-w-lg">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#C8C1B4]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes, categories, or aliases (e.g. BBB, dosa)…"
            aria-label="Search menu items"
            className="min-h-13 w-full rounded-2xl border border-[#4F4B42] bg-[#33312B] pr-4 pl-12 text-base font-medium text-[#F5F0E7] placeholder:text-[#C8C1B4] focus:border-[#D97745] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 text-sm text-[#C8C1B4]">
          <span>
            Showing <strong className="text-[#F5F0E7]">{filtered.length}</strong> of {menu.length}{' '}
            dishes
          </span>
        </div>
      </div>

      {/* Responsive landscape grid */}
      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((item) => (
          <Card
            key={item.id}
            animateIn
            className={`flex h-full items-center justify-between gap-4 p-5 transition-colors ${
              item.available ? 'border-[#4F4B42]' : 'border-[#B94A48] bg-[#B94A48]/10'
            }`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="sd-heading text-xl font-extrabold text-[#F5F0E7]">
                  {item.name}
                </h3>
                <Badge tone={item.available ? 'sage' : 'brick'}>
                  {item.available ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Available</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Unavailable</span>
                    </>
                  )}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-[#C8C1B4]">
                {item.category} · {SMARTDINE_CONFIG.currencySymbol}
                {item.price}
              </p>
              {item.contains.length > 0 && (
                <p className="mt-1 text-xs text-[#C8C1B4]/80">
                  Contains: {item.contains.join(', ')}
                </p>
              )}
            </div>

            {/* Big accessible toggle switch */}
            <button
              type="button"
              role="switch"
              aria-checked={item.available}
              aria-label={`Toggle ${item.name} availability`}
              onClick={() => onToggleAvailability(item.id)}
              className={`relative inline-flex h-12 w-22 shrink-0 items-center rounded-full border-2 p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                item.available
                  ? 'border-[#43866B] bg-[#43866B]'
                  : 'border-[#B94A48] bg-[#B94A48]'
              }`}
            >
              <span
                className={`inline-block h-9 w-9 rounded-full bg-[#F5F0E7] shadow-md transition-transform ${
                  item.available ? 'translate-x-10' : 'translate-x-0'
                }`}
              />
            </button>
          </Card>
        ))}
      </div>
    </section>
  );
}
