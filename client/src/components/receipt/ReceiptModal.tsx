import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SD_MOTION } from '../../design-system/tokens';
import { Receipt, type ReceiptData, type ReceiptKind } from './Receipt';

interface ReceiptModalProps {
  data: ReceiptData;
  /** Slips this screen can print; the first is shown first */
  kinds: ReceiptKind[];
  /** Dark on the kitchen display, light on the waiter phone */
  surface: 'dark' | 'light';
  onClose: () => void;
}

const KIND_LABEL: Record<ReceiptKind, { tab: string; title: string; action: string }> = {
  kot: { tab: 'Kitchen ticket', title: 'Print kitchen ticket', action: 'Print kitchen ticket' },
  bill: { tab: 'Bill', title: 'Print bill', action: 'Print bill' },
};

/**
 * Preview + print for a slip. The preview feeds out of a printer slot; printing uses a
 * separate copy portalled under <body>, so the page behind never ends up on paper.
 */
export function ReceiptModal({ data, kinds, surface, onClose }: ReceiptModalProps) {
  const [kind, setKind] = useState<ReceiptKind>(kinds[0] ?? 'kot');
  const printButtonRef = useRef<HTMLButtonElement>(null);
  const dark = surface === 'dark';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    printButtonRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const label = KIND_LABEL[kind];

  if (typeof document === 'undefined') return null;

  // Portalled to <body>: the waiter phone frame uses backdrop-filter, which would trap a fixed overlay inside it.
  return createPortal(
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={SD_MOTION.micro}
        className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center ${
          dark ? 'bg-black/65' : 'bg-ink/45'
        } backdrop-blur-sm`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sd-receipt-title"
        onClick={onClose}
      >
        <motion.div
          initial={{ y: 24, scale: 0.97 }}
          animate={{ y: 0, scale: 1 }}
          exit={{ y: 24, scale: 0.97 }}
          transition={SD_MOTION.dialog}
          className="my-auto flex w-full max-w-[360px] flex-col items-stretch"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2
              id="sd-receipt-title"
              className={`font-wide text-xl font-bold ${dark ? 'text-chalk' : 'text-paper'}`}
            >
              {label.title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${
                dark ? 'text-chalk hover:bg-white/10' : 'text-paper hover:bg-white/15'
              }`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {kinds.length > 1 && (
            <div
              role="tablist"
              aria-label="Slip to print"
              className={`mb-4 grid grid-cols-2 rounded-2xl p-1 ${dark ? 'glass-track-dark' : 'glass-track'}`}
            >
              {kinds.map((k) => {
                const selected = k === kind;
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setKind(k)}
                    className={`relative min-h-11 rounded-xl font-semibold transition-colors ${
                      selected ? 'text-ink' : dark ? 'text-chalk-muted hover:text-chalk' : 'text-paper/80 hover:text-paper'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="sd-receipt-tab"
                        transition={SD_MOTION.spring}
                        aria-hidden="true"
                        className="glass-pill absolute inset-0 rounded-xl"
                      />
                    )}
                    <span className="relative z-10">{KIND_LABEL[k].tab}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Printer: a steel slot the slip feeds out of */}
          <div className="relative z-10 mx-1 h-5 rounded-full bg-gradient-to-b from-[#3a4a42] to-[#0c1712] shadow-[0_6px_14px_-6px_rgba(0,0,0,0.7)]">
            <div className="absolute inset-x-5 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-black/80" />
          </div>
          <div className="-mt-2.5 overflow-hidden px-4 pb-6">
            <AnimatePresence mode="wait" initial={true}>
              <motion.div
                key={kind}
                initial={{ y: '-101%' }}
                animate={{ y: ['-101%', '-64%', '-62%', '-30%', '-28%', '0%'] }}
                exit={{ y: '-101%', transition: { duration: 0.28, ease: [0.5, 0, 0.75, 0] } }}
                transition={{ duration: 0.9, times: [0, 0.3, 0.38, 0.66, 0.74, 1], ease: 'easeOut' }}
                className="drop-shadow-[0_18px_22px_rgba(0,0,0,0.35)]"
              >
                <div className="receipt-edges mx-auto max-h-[58vh] w-fit overflow-y-auto bg-white">
                  <Receipt data={data} kind={kind} />
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flex gap-2">
            <button
              ref={printButtonRef}
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-turmeric text-lg font-semibold text-ink shadow-[inset_0_-3px_0_rgba(15,42,29,0.2)] hover:bg-[#FFC21A]"
            >
              <Printer className="h-5 w-5" aria-hidden="true" />
              {label.action}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`inline-flex min-h-13 items-center rounded-2xl px-5 font-semibold ring-1 ring-inset ${
                dark ? 'text-chalk ring-white/25 hover:bg-white/10' : 'text-paper ring-white/40 hover:bg-white/15'
              }`}
            >
              Close
            </button>
          </div>
        </motion.div>
      </motion.div>

      <div id="sd-print-root" aria-hidden="true">
        <Receipt data={data} kind={kind} />
      </div>
    </>,
    document.body
  );
}
