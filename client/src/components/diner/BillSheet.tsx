import type { Bill } from '@smartdine/shared';
import { useT } from '../../diner/i18n';
import { Sheet } from '../ui/Sheet';
import { rupees } from './DishBits';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The digital bill, set like the thermal slip the counter would print. */
export function BillSheet({ bill, onClose, onAskBill, asked }: { bill: Bill; onClose: () => void; onAskBill: () => void; asked: boolean }) {
  const { t } = useT();
  const issued = new Date(bill.issued_at);
  return (
    <Sheet
      titleId="bill-title"
      title={t.bill}
      subtitle={`${bill.restaurant}, ${t.table} ${bill.table_number}`}
      onClose={onClose}
      closeLabel={t.close}
      zIndex="z-50"
      footer={
        <button type="button" disabled={asked} onClick={onAskBill} className="h-12 w-full rounded-2xl bg-ink text-lg font-bold text-steel disabled:bg-leaf-tint disabled:text-leaf-deep">
          {asked ? t.requested : t.askForBill}
        </button>
      }
    >
      <div className="mx-auto max-w-sm rounded-md bg-white px-5 py-6 font-mono text-[0.92rem] text-black shadow-slip [font-family:ui-monospace,'SF_Mono',Menlo,monospace]">
        <p className="text-center text-base font-bold">{bill.restaurant}</p>
        <p className="mt-1 text-center text-xs">Bill {bill.bill_number}</p>
        <p className="text-center text-xs">
          {issued.toLocaleDateString('en-IN')} {issued.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}, {t.table} {bill.table_number}
        </p>
        <div className="my-3 border-t-2 border-dashed border-black/70" />
        <ul className="space-y-1.5">
          {bill.lines.map((l) => (
            <li key={l.menu_item_id} className="flex justify-between gap-3">
              <span>
                {l.name}
                <span className="block text-xs">{l.quantity} × {rupees(l.unit_price)}</span>
              </span>
              <span className="tnum">{money(l.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="my-3 border-t-2 border-dashed border-black/70" />
        <dl className="space-y-1">
          <div className="flex justify-between"><dt>{t.subtotal}</dt><dd className="tnum">{money(bill.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>CGST {bill.gst_rate_percent / 2}%</dt><dd className="tnum">{money(bill.cgst)}</dd></div>
          <div className="flex justify-between"><dt>SGST {bill.gst_rate_percent / 2}%</dt><dd className="tnum">{money(bill.sgst)}</dd></div>
          {bill.round_off !== 0 && <div className="flex justify-between"><dt>Round off</dt><dd className="tnum">{money(bill.round_off)}</dd></div>}
        </dl>
        <div className="my-3 border-t-[4px] border-double border-black/70" />
        <div className="flex justify-between text-lg font-bold"><span>{t.total}</span><span className="tnum">{money(bill.total)}</span></div>
      </div>
    </Sheet>
  );
}
