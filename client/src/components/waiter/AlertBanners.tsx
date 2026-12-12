import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Flame,
  HelpCircle,
  MessageSquareWarning,
  Plus,
  RotateCcw,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { UnavailableItemReport, UnsupportedModifierReport } from '@smartdine/shared';
import { SD_MOTION } from '../../design-system/tokens';
import type { AlreadyStartedPrompt, KitchenToast } from '../../types/waiter';
import { Button } from '../ui/Button';
import { Notification } from '../ui/Notification';

interface AlertBannersProps {
  isOffline: boolean;
  onReconnect: () => void;
  errorMessage: string | null;
  errorTitle?: string;
  errorDiagnostic?: string | null;
  onRetryError: () => void;
  onSwitchToBrowserFallback?: () => void;
  onDismissError: () => void;
  unavailableItems: UnavailableItemReport[];
  revealedAlternatives: Record<string, boolean>;
  onRequestAlternatives: (requested: string) => void;
  onPickAlternative: (requested: string, alternativeName: string) => void;
  onDismissUnavailable: (requested: string) => void;
  unknownItems: string[];
  onDismissUnknown: () => void;
  unsupportedModifiers: UnsupportedModifierReport[];
  onKeepSpecialNote: (report: UnsupportedModifierReport) => void;
  onUseValidModifier: (report: UnsupportedModifierReport, validMod: string) => void;
  onDismissUnsupportedModifier: (report: UnsupportedModifierReport) => void;
  kitchenToast: KitchenToast | null;
  onDismissToast: () => void;
  alreadyStartedPrompt: AlreadyStartedPrompt | null;
  onConfirmAlreadyStarted: () => void;
  onCancelAlreadyStarted: () => void;
}

type Tone = 'kumkum' | 'turmeric' | 'neutral' | 'ink';

const SHELL: Record<Tone, { box: string; bar: string; icon: string; body: string }> = {
  kumkum: {
    box: 'bg-paper text-ink ring-1 ring-kumkum/35',
    bar: 'bg-kumkum',
    icon: 'text-kumkum',
    body: 'text-ink-2',
  },
  turmeric: {
    box: 'bg-paper text-ink ring-1 ring-turmeric-deep/45',
    bar: 'bg-turmeric',
    icon: 'text-turmeric-deep',
    body: 'text-ink-2',
  },
  neutral: {
    box: 'bg-paper text-ink ring-1 ring-steel-3',
    bar: 'bg-ink-3',
    icon: 'text-ink-2',
    body: 'text-ink-2',
  },
  ink: {
    box: 'bg-ink text-steel',
    bar: 'bg-turmeric',
    icon: 'text-turmeric',
    body: 'text-steel-3',
  },
};

function AlertShell({
  tone,
  icon: Icon,
  title,
  body,
  onDismiss,
  dismissLabel,
  role = 'alert',
  labelledBy,
  children,
}: {
  tone: Tone;
  icon: typeof AlertTriangle;
  title: ReactNode;
  body?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  role?: 'alert' | 'alertdialog';
  labelledBy?: string;
  children?: ReactNode;
}) {
  const s = SHELL[tone];
  return (
    <motion.div
      role={role}
      aria-labelledby={labelledBy}
      layout
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40 }}
      transition={SD_MOTION.dialog}
      className={`relative overflow-hidden rounded-[20px] py-3.5 pr-2 pl-5 ${s.box}`}
    >
      <span className={`absolute inset-y-0 left-0 w-1.5 ${s.bar}`} aria-hidden="true" />
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${s.icon}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 pr-1">
          <p id={labelledBy} className="leading-snug font-semibold">
            {title}
          </p>
          {body && <div className={`mt-0.5 leading-snug ${s.body}`}>{body}</div>}
          {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel}
            className={`-mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              tone === 'ink' ? 'hover:bg-white/10' : 'hover:bg-steel-2'
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </motion.div>
  );
}

export function AlertBanners({
  isOffline,
  onReconnect,
  errorMessage,
  errorTitle = "Couldn't process that",
  errorDiagnostic,
  onRetryError,
  onSwitchToBrowserFallback,
  onDismissError,
  unavailableItems,
  revealedAlternatives,
  onRequestAlternatives,
  onPickAlternative,
  onDismissUnavailable,
  unknownItems,
  onDismissUnknown,
  unsupportedModifiers,
  onKeepSpecialNote,
  onUseValidModifier,
  onDismissUnsupportedModifier,
  kitchenToast,
  onDismissToast,
  alreadyStartedPrompt,
  onConfirmAlreadyStarted,
  onCancelAlreadyStarted,
}: AlertBannersProps) {
  return (
    <div className="space-y-2.5 empty:hidden">
      <AnimatePresence initial={false}>
        {isOffline && (
          <AlertShell
            key="offline"
            tone="ink"
            icon={WifiOff}
            title="Connection lost"
            body="Nothing is sent while offline. Orders stay on this phone until you reconnect."
          >
            <Button surface="dark" variant="primary" size="sm" onClick={onReconnect}>
              Reconnect
            </Button>
          </AlertShell>
        )}

        {errorMessage && (
          <AlertShell
            key="error"
            tone="kumkum"
            icon={AlertTriangle}
            title={errorTitle}
            body={
              <>
                <p>{errorMessage}</p>
                {import.meta.env?.DEV && errorDiagnostic && (
                  <p className="mt-1.5 rounded-lg bg-steel px-2 py-1 text-sm text-ink-2">
                    Dev: {errorDiagnostic}
                  </p>
                )}
              </>
            }
            onDismiss={onDismissError}
            dismissLabel="Dismiss error"
          >
            <Button surface="light" variant="danger" size="sm" onClick={onRetryError}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
            {onSwitchToBrowserFallback && (
              <Button surface="light" variant="secondary" size="sm" onClick={onSwitchToBrowserFallback}>
                Switch to browser speech
              </Button>
            )}
          </AlertShell>
        )}

        {kitchenToast && (
          <Notification
            key={kitchenToast.id}
            surface="light"
            tone={
              kitchenToast.status === 'ready' || kitchenToast.status === 'acknowledged'
                ? 'leaf'
                : kitchenToast.status === 'cannot_make'
                  ? 'kumkum'
                  : 'turmeric'
            }
            title={
              kitchenToast.isMenuBroadcast
                ? 'Menu update from the kitchen'
                : `Kitchen, table ${kitchenToast.tableNumber}`
            }
            description={`${kitchenToast.itemName}: ${kitchenToast.message}`}
            onDismiss={onDismissToast}
          />
        )}

        {alreadyStartedPrompt && (
          <AlertShell
            key="already-started"
            tone="turmeric"
            icon={Flame}
            role="alertdialog"
            labelledBy="already-started-title"
            title={`Chef has already started ${alreadyStartedPrompt.dishName}`}
            body={`You're about to: ${alreadyStartedPrompt.actionLabel}. Check with the chef before changing it.`}
          >
            <Button surface="light" variant="primary" size="sm" onClick={onConfirmAlreadyStarted}>
              Chef agreed, update
            </Button>
            <Button surface="light" variant="secondary" size="sm" onClick={onCancelAlreadyStarted}>
              Keep it
            </Button>
          </AlertShell>
        )}

        {unavailableItems.map((report) => {
          const showAlternatives =
            Boolean(report.alternatives_requested) || Boolean(revealedAlternatives[report.requested]);

          return (
            <AlertShell
              key={`unavail:${report.requested}`}
              tone="turmeric"
              icon={AlertTriangle}
              title={`${report.requested} is off today`}
              body={
                showAlternatives || report.alternatives.length === 0
                  ? 'Not added to the order.'
                  : 'Not added to the order. Ask the guest, or see what else you can offer.'
              }
              onDismiss={() => onDismissUnavailable(report.requested)}
              dismissLabel={`Dismiss ${report.requested} unavailable notice`}
            >
              {report.alternatives.length > 0 && !showAlternatives && (
                <Button
                  surface="light"
                  variant="secondary"
                  size="sm"
                  onClick={() => onRequestAlternatives(report.requested)}
                >
                  Show alternatives
                </Button>
              )}
              {report.alternatives.length > 0 &&
                showAlternatives &&
                report.alternatives.map((alt, i) => (
                  <motion.span
                    key={alt}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SD_MOTION.card, delay: i * 0.05 }}
                  >
                    <Button
                      surface="light"
                      variant="secondary"
                      size="sm"
                      onClick={() => onPickAlternative(report.requested, alt)}
                    >
                      <Plus className="h-4 w-4 text-leaf" aria-hidden="true" />
                      Add {alt}
                    </Button>
                  </motion.span>
                ))}
            </AlertShell>
          );
        })}

        {unsupportedModifiers.map((report) => (
          <AlertShell
            key={`unsupported:${report.menu_item_id}:${report.modifier}`}
            tone="kumkum"
            icon={MessageSquareWarning}
            title={
              <>
                Unsupported modifier on {report.item_name}: &ldquo;{report.modifier}&rdquo;
              </>
            }
            body="The menu doesn't list this. Confirm with the kitchen before promising it."
            onDismiss={() => onDismissUnsupportedModifier(report)}
            dismissLabel={`Skip unsupported modifier ${report.modifier}`}
          >
            <Button surface="light" variant="primary" size="sm" onClick={() => onKeepSpecialNote(report)}>
              Send as a note to the chef
            </Button>
            {report.valid_options.slice(0, 2).map((opt) => (
              <Button
                key={opt}
                surface="light"
                variant="secondary"
                size="sm"
                onClick={() => onUseValidModifier(report, opt)}
              >
                Use &ldquo;{opt}&rdquo;
              </Button>
            ))}
            <Button
              surface="light"
              variant="ghost"
              size="sm"
              onClick={() => onDismissUnsupportedModifier(report)}
            >
              Skip
            </Button>
          </AlertShell>
        ))}

        {unknownItems.length > 0 && (
          <AlertShell
            key="unknown"
            tone="neutral"
            icon={HelpCircle}
            title={`Not found on menu: ${unknownItems.join(', ')}`}
            body="Nothing was added or swapped. Ask the guest to pick a dish from the menu."
            onDismiss={onDismissUnknown}
            dismissLabel="Dismiss unknown dish notice"
          />
        )}
      </AnimatePresence>
    </div>
  );
}
