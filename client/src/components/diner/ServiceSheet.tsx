import { Check, Droplets, HandHelping, Receipt, ShieldAlert, Utensils } from 'lucide-react';
import type { ServiceRequestKind } from '@smartdine/shared';
import { SERVICE_WORDS, useT } from '../../diner/i18n';
import { Sheet } from '../ui/Sheet';

const KINDS: Array<{ kind: ServiceRequestKind; Icon: typeof Droplets }> = [
  { kind: 'water', Icon: Droplets },
  { kind: 'cutlery', Icon: Utensils },
  { kind: 'bill', Icon: Receipt },
  { kind: 'allergy_check', Icon: ShieldAlert },
  { kind: 'call_staff', Icon: HandHelping },
];

export function ServiceSheet({ sent, busy, onPick, onClose }: { sent: Set<ServiceRequestKind>; busy: ServiceRequestKind | null; onPick: (k: ServiceRequestKind) => void; onClose: () => void }) {
  const { t, lang } = useT();
  return (
    <Sheet titleId="call-title" title={t.callTitle} onClose={onClose} closeLabel={t.close} zIndex="z-50">
      <ul className="grid grid-cols-2 gap-2.5 pb-2">
        {KINDS.map(({ kind, Icon }) => {
          const done = sent.has(kind);
          return (
            <li key={kind} className={kind === 'call_staff' ? 'col-span-2' : ''}>
              <button
                type="button"
                disabled={busy !== null || done}
                onClick={() => onPick(kind)}
                className={`flex h-full min-h-24 w-full flex-col items-start justify-between gap-3 rounded-[22px] p-4 text-left font-bold ${
                  done ? 'bg-leaf-tint text-leaf-deep' : kind === 'allergy_check' ? 'bg-kumkum-tint text-kumkum-deep' : 'bg-steel text-ink'
                } ${busy === kind ? 'opacity-60' : ''}`}
              >
                {done ? <Check className="h-6 w-6" aria-hidden="true" /> : <Icon className="h-6 w-6" aria-hidden="true" />}
                <span className="text-[1.05rem] leading-tight">
                  {SERVICE_WORDS[lang][kind]}
                  {done && <span className="mt-0.5 block text-sm font-medium">{t.requested}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
