import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { motion } from 'motion/react';
import { SMARTDINE_CONFIG, isProtectedModifier, type MenuItem } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { ChefTicket } from '../../types/chef';
import { Button } from '../ui/Button';

interface PrintTicketModalProps {
  ticket: ChefTicket;
  menuById: Map<string, MenuItem>;
  onClose: () => void;
}

export function PrintTicketModal({ ticket, menuById, onClose }: PrintTicketModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeItems = ticket.items.filter(
    (item) =>
      item.itemStatus !== 'removed' &&
      item.itemStatus !== 'cannot_make' &&
      item.changeMarker !== 'removed'
  );

  return (
    <motion.div
      id="sd-print-modal-root"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.micro}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-ticket-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={SD_MOTION.card}
        className="w-full max-w-md rounded-2xl border border-[#4F4B42] bg-[#33312B] p-5 text-[#F5F0E7] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3">
          <h2 id="print-ticket-title" className="text-lg font-extrabold">
            Print Kitchen Ticket
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close print preview"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#3D3A33] text-[#F5F0E7] hover:bg-[#4F4B42]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Printable KOT sheet */}
        <div
          id="sd-print-ticket"
          className="max-h-[65vh] overflow-y-auto rounded-xl bg-[#F5F0E7] p-6 font-mono text-[#24231F]"
        >
          <div className="border-b-2 border-dashed border-[#24231F]/40 pb-3 text-center">
            <p className="text-sm font-bold uppercase tracking-widest">
              {SMARTDINE_CONFIG.restaurantName}
            </p>
            <p className="mt-1 text-2xl font-extrabold">TABLE {ticket.tableNumber}</p>
            {ticket.revision > 1 && (
              <p className="mt-1 inline-block border border-[#24231F] px-2 py-0.5 text-xs font-extrabold uppercase">
                ** UPDATED TICKET · REV {ticket.revision} **
              </p>
            )}
            <p className="mt-1 text-xs">
              Waiter: {ticket.waiterName} · Rev {ticket.revision} ·{' '}
              {new Date(ticket.createdAtMs).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          </div>

          {activeItems.length === 0 ? (
            <p className="my-6 text-center text-sm font-bold">
              No active cookable items remaining on this ticket.
            </p>
          ) : (
            <ul className="my-4 space-y-3">
              {activeItems.map((item) => {
                const dishName = menuById.get(item.menuItemId)?.name ?? item.menuItemId;
                return (
                  <li key={item.id} className="border-b border-[#24231F]/15 pb-2">
                    <div className="flex flex-wrap items-baseline gap-2 text-lg font-extrabold">
                      <span>{item.quantity}x</span>
                      <span>{dishName}</span>
                      {item.changeMarker === 'new' && (
                        <span className="border border-[#24231F] px-1 text-xs uppercase">[NEW]</span>
                      )}
                      {item.changeMarker === 'changed' && (
                        <span className="border border-[#24231F] px-1 text-xs uppercase">
                          [CHANGED{item.changeNote ? `: ${item.changeNote}` : ''}]
                        </span>
                      )}
                    </div>
                    {item.modifiers.length > 0 && (
                      <p className="mt-1 text-sm font-bold uppercase text-[#B94A48]">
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

          <p className="border-t-2 border-dashed border-[#24231F]/40 pt-3 text-center text-xs">
            SmartDine Voice KOT · Relayed order instructions
          </p>
        </div>

        <div className="mt-4 flex gap-3">
          <Button variant="primary" className="flex-1" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print Ticket</span>
          </Button>
          <Button variant="secondary" onClick={onClose}>
            <span>Close</span>
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
