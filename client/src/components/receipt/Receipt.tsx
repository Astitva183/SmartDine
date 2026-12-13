import type { ReactNode } from 'react';
import { SMARTDINE_CONFIG, isProtectedModifier } from '@smartdine/shared';

export type ReceiptKind = 'kot' | 'bill';

export interface ReceiptLine {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  modifiers: string[];
  marker?: 'none' | 'new' | 'changed';
  changeNote?: string | null;
}

export interface ReceiptData {
  tableNumber: number;
  waiterName: string;
  revision: number;
  /** When the order was opened; printed on both slips */
  createdAtMs: number;
  /** Server ticket id when there is one; the slip shows a short form of it */
  ticketId?: string | null;
  lines: ReceiptLine[];
}

/** Restaurant food in India is billed at 5% GST, split evenly between the centre and the state. */
const CGST_RATE = 0.025;
const SGST_RATE = 0.025;

const CURRENCY = SMARTDINE_CONFIG.currencySymbol;

function money(value: number) {
  return `${CURRENCY}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function slipNumber(data: ReceiptData) {
  if (data.ticketId) return data.ticketId.replace(/-/g, '').slice(0, 6).toUpperCase();
  const d = new Date(data.createdAtMs);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `T${data.tableNumber}-${hhmm}`;
}

export function computeBillTotals(lines: ReceiptLine[]) {
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const cgst = Math.round(subtotal * CGST_RATE * 100) / 100;
  const sgst = Math.round(subtotal * SGST_RATE * 100) / 100;
  const exact = subtotal + cgst + sgst;
  const total = Math.round(exact);
  const roundOff = Math.round((total - exact) * 100) / 100;
  return { subtotal, cgst, sgst, roundOff, total };
}

function Rule({ heavy = false }: { heavy?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`my-2.5 border-t-2 ${heavy ? 'border-double border-t-[4px]' : 'border-dashed'} border-black/70`}
    />
  );
}

function Row({ left, right, strong = false }: { left: ReactNode; right: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
      <span className="min-w-0">{left}</span>
      <span className="shrink-0 text-right tnum">{right}</span>
    </div>
  );
}

function Header({ data, kind }: { data: ReceiptData; kind: ReceiptKind }) {
  const opened = new Date(data.createdAtMs);
  const date = opened.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = opened.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

  return (
    <header>
      <div className="text-center">
        <p lang="kn" className="font-kannada text-[1.35rem] leading-tight font-bold">
          ನಮ್ಮ ದರ್ಶಿನಿ
        </p>
        <p className="font-sans text-[0.95rem] font-bold tracking-[0.18em] uppercase font-wide">
          {SMARTDINE_CONFIG.restaurantName}
        </p>
        <p className="mt-1 text-[0.8rem]">{kind === 'bill' ? 'Tax invoice' : 'Kitchen order ticket'}</p>
      </div>

      {kind === 'kot' && (
        <div className="mt-3 text-center">
          <p className="font-sans text-[2.6rem] leading-none font-bold font-wide">T{data.tableNumber}</p>
          {data.revision > 1 && (
            <p className="mt-2 inline-block bg-black px-2 py-0.5 text-[0.8rem] font-bold text-white">
              UPDATED · REV {data.revision}
            </p>
          )}
        </div>
      )}

      <Rule />
      <div className="space-y-0.5 text-[0.82rem]">
        <Row left={kind === 'bill' ? `Bill ${slipNumber(data)}` : `KOT ${slipNumber(data)}`} right={date} />
        <Row left={`Table ${data.tableNumber}`} right={time} />
        <Row left={`Waiter ${data.waiterName}`} right={kind === 'kot' ? `Rev ${data.revision}` : ''} />
      </div>
      <Rule />
    </header>
  );
}

function KitchenBody({ lines }: { lines: ReceiptLine[] }) {
  const pieces = lines.reduce((n, l) => n + l.quantity, 0);
  if (lines.length === 0) {
    return <p className="py-4 text-center font-bold">Nothing left to cook on this ticket.</p>;
  }
  return (
    <>
      <ul className="space-y-2.5">
        {lines.map((line) => (
          <li key={line.id} className="break-inside-avoid">
            <div className="grid grid-cols-[2.2rem_1fr] items-baseline gap-x-1">
              <span className="text-[1.25rem] font-bold tnum">{line.quantity}×</span>
              <span className="text-[1.1rem] leading-snug font-bold uppercase">
                {line.name}
                {line.marker === 'new' && (
                  <span className="ml-2 inline-block border-2 border-black px-1 align-middle text-[0.68rem] leading-tight">
                    NEW
                  </span>
                )}
                {line.marker === 'changed' && (
                  <span className="ml-2 inline-block border-2 border-black px-1 align-middle text-[0.68rem] leading-tight">
                    CHANGED
                  </span>
                )}
              </span>
              {line.marker === 'changed' && line.changeNote && (
                <span className="col-start-2 text-[0.8rem]">{line.changeNote}</span>
              )}
              {line.modifiers.map((mod) =>
                isProtectedModifier(mod) ? (
                  <span
                    key={mod}
                    className="col-start-2 mt-1 inline-block w-fit bg-black px-1.5 text-[0.85rem] font-bold text-white uppercase"
                  >
                    !! {mod}
                  </span>
                ) : (
                  <span key={mod} className="col-start-2 text-[0.9rem] font-bold uppercase">
                    &gt; {mod}
                  </span>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
      <Rule />
      <Row left={`${lines.length} ${lines.length === 1 ? 'dish' : 'dishes'}`} right={`${pieces} plates`} strong />
    </>
  );
}

function BillBody({ lines }: { lines: ReceiptLine[] }) {
  const totals = computeBillTotals(lines);
  const pieces = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <>
      <div className="grid grid-cols-[1fr_2rem_4.6rem] gap-x-2 text-[0.75rem] font-bold">
        <span>Item</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Amount</span>
      </div>
      <div aria-hidden="true" className="my-1.5 border-t border-black/50" />
      {lines.length === 0 ? (
        <p className="py-3 text-center">No items on this table yet.</p>
      ) : (
        <ul className="space-y-1.5 text-[0.88rem]">
          {lines.map((line) => (
            <li key={line.id} className="grid grid-cols-[1fr_2rem_4.6rem] items-baseline gap-x-2 break-inside-avoid">
              <span className="leading-snug">{line.name}</span>
              <span className="text-right tnum">{line.quantity}</span>
              <span className="text-right tnum">{money(line.unitPrice * line.quantity)}</span>
              <span className="col-span-3 text-[0.74rem] text-black/70">
                {line.quantity} × {money(line.unitPrice)}
                {line.modifiers.length > 0 ? `, ${line.modifiers.join(', ')}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Rule />
      <div className="space-y-0.5 text-[0.85rem]">
        <Row left="Subtotal" right={money(totals.subtotal)} />
        <Row left="CGST 2.5%" right={money(totals.cgst)} />
        <Row left="SGST 2.5%" right={money(totals.sgst)} />
        {totals.roundOff !== 0 && <Row left="Round off" right={money(totals.roundOff)} />}
      </div>
      <Rule heavy />
      <div className="flex items-baseline justify-between">
        <span className="text-[1rem] font-bold">Total</span>
        <span className="font-sans text-[1.7rem] leading-none font-bold font-wide tnum">
          {CURRENCY}
          {totals.total.toLocaleString('en-IN')}
        </span>
      </div>
      <Rule heavy />
      <p className="text-center text-[0.8rem]">
        {lines.length} {lines.length === 1 ? 'dish' : 'dishes'}, {pieces} {pieces === 1 ? 'plate' : 'plates'}
      </p>
    </>
  );
}

/**
 * One 72 mm slip. The same markup is shown in the preview and sent to the printer,
 * so what the cashier sees is what comes out. Black only: thermal printers have no colour.
 */
export function Receipt({ data, kind }: { data: ReceiptData; kind: ReceiptKind }) {
  return (
    <article className="sd-receipt w-[72mm] max-w-full bg-white px-[5mm] py-[6mm] text-black" aria-label={kind === 'bill' ? 'Bill' : 'Kitchen ticket'}>
      <Header data={data} kind={kind} />
      {kind === 'kot' ? <KitchenBody lines={data.lines} /> : <BillBody lines={data.lines} />}
      <footer className="mt-3 text-center text-[0.78rem]">
        {kind === 'bill' ? (
          <>
            <p lang="kn" className="font-kannada text-[1rem] font-bold">
              ಧನ್ಯವಾದಗಳು
            </p>
            <p>Thank you, visit again</p>
          </>
        ) : (
          <p>Taken by voice on SmartDine</p>
        )}
      </footer>
    </article>
  );
}
