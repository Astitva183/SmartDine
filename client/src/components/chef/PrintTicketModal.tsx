import { useMemo } from 'react';
import type { MenuItem } from '@smartdine/shared';
import type { ChefTicket } from '../../types/chef';
import { ReceiptModal } from '../receipt/ReceiptModal';
import { type ReceiptData } from '../receipt/Receipt';

interface PrintTicketModalProps {
  ticket: ChefTicket;
  menuById: Map<string, MenuItem>;
  onClose: () => void;
}

/** Cookable lines of a kitchen ticket, priced from the menu, ready for either slip. */
export function chefTicketToReceipt(ticket: ChefTicket, menuById: Map<string, MenuItem>): ReceiptData {
  return {
      tableNumber: ticket.tableNumber,
      waiterName: ticket.waiterName,
      revision: ticket.revision,
      createdAtMs: ticket.createdAtMs,
      ticketId: ticket.id,
      lines: ticket.items
        .filter(
          (item) =>
            item.itemStatus !== 'removed' && item.itemStatus !== 'cannot_make' && item.changeMarker !== 'removed'
        )
        .map((item) => {
          const menuItem = menuById.get(item.menuItemId);
          return {
            id: item.id,
            name: menuItem?.name ?? item.menuItemId,
            quantity: item.quantity,
            unitPrice: menuItem?.price ?? 0,
            modifiers: item.modifiers,
            marker: item.changeMarker === 'removed' ? 'none' : item.changeMarker,
            changeNote: item.changeNote,
          };
        }),
  };
}

/** Kitchen ticket first; the bill is one tab away for the counter. */
export function PrintTicketModal({ ticket, menuById, onClose }: PrintTicketModalProps) {
  const data = useMemo(() => chefTicketToReceipt(ticket, menuById), [ticket, menuById]);

  return <ReceiptModal data={data} kinds={['kot', 'bill']} surface="dark" onClose={onClose} />;
}
