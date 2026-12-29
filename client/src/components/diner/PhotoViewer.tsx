import { useEffect } from 'react';
import { motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import type { DinerMenuItem, DinerPreferences } from '@smartdine/shared';
import { DISH_PHOTO_CREDITS, dishPhotoUrl } from '../../data/dishPhotos';
import { SD_MOTION } from '../../design-system/tokens';
import { useT } from '../../diner/i18n';
import { AllergenTags, SpiceMeter, VegMark, rupees } from './DishBits';

/** A dish photo opened full screen from any plate: the dish, its price and allergens, Add and More. */
export function PhotoViewer({
  dish,
  preferences,
  onClose,
  onAdd,
  onDetails,
}: {
  dish: DinerMenuItem;
  preferences: DinerPreferences;
  onClose: () => void;
  onAdd: (id: string) => void;
  onDetails: (id: string) => void;
}) {
  const { t } = useT();
  const src = dishPhotoUrl(dish.id);
  const credit = DISH_PHOTO_CREDITS[dish.id];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.micro}
      onClick={onClose}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#0c1a13]/92 px-4 pt-[env(safe-area-inset-top)] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md"
    >
      <button type="button" onClick={onClose} aria-label={t.close} className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-chalk/12 text-chalk">
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
      <motion.div
        initial={{ scale: 0.86, y: 24 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 16 }}
        transition={SD_MOTION.spring}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md"
      >
        {src && <img src={src} alt={dish.name} className="aspect-square w-full rounded-[28px] object-cover shadow-[0_30px_60px_-20px_rgba(0,0,0,0.7)]" />}
        <div className="mt-4 text-chalk">
          <h2 id="photo-title" className="flex items-center gap-2 text-2xl font-bold">
            <VegMark veg={dish.is_veg} className="bg-paper" />
            {dish.name}
          </h2>
          <p className="mt-1 flex items-center gap-3 text-chalk-muted">
            <span className="text-lg font-semibold text-chalk tnum">{rupees(dish.price)}</span>
            <SpiceMeter level={dish.spice_level} />
          </p>
          {dish.allergens.length > 0 && (
            <div className="mt-3 rounded-2xl bg-paper p-2.5">
              <AllergenTags allergens={dish.allergens} avoid={preferences.avoid} />
            </div>
          )}
          <div className="mt-4 flex gap-3">
            <button type="button" onClick={() => onDetails(dish.id)} className="h-12 flex-1 rounded-2xl font-semibold text-chalk ring-1 ring-chalk/30">
              {t.whatsInIt}
            </button>
            <button
              type="button"
              disabled={!dish.available}
              onClick={() => onAdd(dish.id)}
              className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-turmeric text-lg font-bold text-ink disabled:opacity-50"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              {dish.available ? t.add : t.soldOut}
            </button>
          </div>
          {credit && (
            <p className="mt-3 text-xs text-chalk-muted/80">
              Photo: {credit.artist}, {credit.license}
            </p>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
