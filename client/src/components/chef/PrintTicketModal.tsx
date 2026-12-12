import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG, isProtectedModifier, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { ChefTicket } from '../../types/chef';

interface PrintTicketModalProps {
  ticket: ChefTicket;
  menuById: Map<string, MenuItem>;
  onClose: () => void;
}

/** Preview of the thermal-printer KOT. Uppercase here is deliberate: it is what the printer produces. */
export function PrintTicketModal({ ticket, menuById, onClose }: PrintTicketModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeItems = ticket.items.filter(
    (item) =>
      item.itemStatus !== 'removed' && item.itemStatus !== 'cannot_make' && item.changeMarker !== 'removed'
  );

  return (
    <motion.div
      id="sd-print-modal-root"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.micro}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-ticket-title"
      onClick={onClose}
    >
      <div className="flex w-full max-w-sm flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex w-full items-center justify-between">
          <h2 id="print-ticket-title" className="font-wide text-xl font-bold text-chalk">
            Print kitchen ticket
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close print preview"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-chalk hover:bg-white/10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* The slip feeds out of the printer from the top */}
        <div className="w-full overflow-hidden">
          <motion.div
            id="sd-print-ticket"
            initial={{ y: '-100%' }}
            animate={{ y: 0 }}
            exit={{ y: '-100%' }}
            transition={{ duration: 0.7, ease: [0.25, 1, 0.5, 1] }}
            className="perforated font-cond max-h-[62vh] w-full overflow-y-auto bg-paper px-6 pt-6 pb-8 text-ink"
          >
            <div className="border-b-2 border-dashed border-ink/40 pb-3 text-center">
              <p className="text-base font-bold tracking-[0.2em] uppercase">{SMARTDINE_CONFIG.restaurantName}</p>
              <p className="mt-1 text-3xl font-bold">TABLE {ticket.tableNumber}</p>
              {ticket.revision > 1 && (
                <p className="mt-1.5 inline-block border-2 border-ink px-2 py-0.5 text-sm font-bold uppercase">
                  ** UPDATED TICKET · REV {ticket.revision} **
                </p>
              )}
              <p className="mt-1.5 text-sm">
                Waiter: {ticket.waiterName} · Rev {ticket.revision} ·{' '}
                {new Date(ticket.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            {activeItems.length === 0 ? (
              <p className="my-6 text-center font-bold">No active cookable items remaining on this ticket.</p>
            ) : (
              <ul className="my-4 space-y-3">
                {activeItems.map((item) => {
                  const dishName = menuById.get(item.menuItemId)?.name ?? item.menuItemId;
                  return (
                    <li key={item.id} className="border-b border-ink/15 pb-2.5">
                      <div className="flex flex-wrap items-baseline gap-2 text-xl font-bold">
                        <span className="tnum">{item.quantity}x</span>
                        <span>{dishName}</span>
                        {item.changeMarker === 'new' && (
                          <span className="border border-ink px-1 text-sm uppercase">[NEW]</span>
                        )}
                        {item.changeMarker === 'changed' && (
                          <span className="border border-ink px-1 text-sm uppercase">
                            [CHANGED{item.changeNote ? `: ${item.changeNote}` : ''}]
                          </span>
                        )}
                      </div>
                      {item.modifiers.length > 0 && (
                        <p className="mt-1 font-bold text-kumkum uppercase">
                          **{' '}
                          {item.modifiers
                            .map((mod) => (isProtectedModifier(mod) ? `[DIETARY] ${mod}` : mod))
                            .join(', ')}{' '}
                          **
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="border-t-2 border-dashed border-ink/40 pt-3 text-center text-sm">
              SmartDine Voice KOT · Relayed order instructions
            </p>
          </motion.div>
        </div>

        <div className="mt-5 flex w-full gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-turmeric text-lg font-semibold text-ink hover:bg-[#FFC21A]"
          >
            <Printer className="h-5 w-5" aria-hidden="true" />
            Print ticket
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-13 items-center rounded-2xl px-5 font-semibold text-chalk ring-1 ring-inset ring-white/25 hover:bg-white/10"
          >
            Close
          </button>
        </div>
      </div>
    </motion.div>
  );
}
