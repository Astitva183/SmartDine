import { AlertTriangle, HelpCircle, MessageSquareWarning, RotateCcw, WifiOff, X } from 'lucide-react';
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

export function AlertBanners({
  isOffline,
  onReconnect,
  errorMessage,
  errorTitle = "Couldn't process request",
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
    <div className="space-y-2.5">
      {/* Offline Banner */}
      {isOffline && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#4F4B42] bg-[#24231F] px-4 py-3 text-[#F5F0E7] shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-5 w-5 shrink-0 text-[#D97745]" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Connection lost</p>
              <p className="text-xs text-[#C8C1B4]">
                Offline — changes are not sent silently.
              </p>
            </div>
          </div>
          <Button surface="dark" variant="primary" size="sm" onClick={onReconnect}>
            Reconnect
          </Button>
        </div>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#B94A48] bg-[#F9E8E8] px-4 py-3 text-[#6B2321] shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B94A48]" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">{errorTitle}</p>
              <p className="text-xs">{errorMessage}</p>
              {import.meta.env?.DEV && errorDiagnostic && (
                <p className="mt-1 rounded-lg bg-black/5 px-2 py-1 font-mono text-[11px] text-[#6B2321]">
                  Dev: {errorDiagnostic}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {onSwitchToBrowserFallback && (
              <Button surface="light" variant="secondary" size="sm" onClick={onSwitchToBrowserFallback}>
                Use Browser STT
              </Button>
            )}
            <Button surface="light" variant="danger" size="sm" onClick={onRetryError}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
            <button
              type="button"
              onClick={onDismissError}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#6B2321] hover:bg-black/5"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Kitchen Response Toast */}
      <AnimatePresence>
        {kitchenToast && (
          <Notification
            key={kitchenToast.id}
            surface="light"
            tone={
              kitchenToast.status === 'ready' || kitchenToast.status === 'acknowledged'
                ? 'sage'
                : kitchenToast.status === 'cannot_make'
                ? 'brick'
                : 'terracotta'
            }
            title={
              kitchenToast.isMenuBroadcast
                ? 'Menu Update · Kitchen'
                : `Kitchen · Table ${kitchenToast.tableNumber}`
            }
            description={`${kitchenToast.itemName}: ${kitchenToast.message}`}
            onDismiss={onDismissToast}
          />
        )}
      </AnimatePresence>

      {/* Unavailable Dish Banner(s): Alternatives shown ONLY if waiter requested */}
      {unavailableItems.map((report) => {
        const showAlternatives =
          Boolean(report.alternatives_requested) || Boolean(revealedAlternatives[report.requested]);

        return (
          <motion.div
            key={report.requested}
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SD_MOTION.card}
            className="rounded-2xl border border-[#D97745] bg-[#F7E8DF] p-4 text-[#24231F] shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B94A48]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">
                    {report.requested} is currently unavailable
                  </p>
                  <p className="text-xs text-[#5E5A50]">
                    Not added to order.
                    {!showAlternatives && report.alternatives.length > 0
                      ? ' Ask customer or tap below for alternatives.'
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDismissUnavailable(report.requested)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#5E5A50] hover:bg-black/5"
                aria-label={`Dismiss ${report.requested} unavailable notice`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {report.alternatives.length > 0 && !showAlternatives && (
              <div className="mt-3">
                <Button
                  surface="light"
                  variant="secondary"
                  size="sm"
                  onClick={() => onRequestAlternatives(report.requested)}
                >
                  Suggest alternatives
                </Button>
              </div>
            )}

            {report.alternatives.length > 0 && showAlternatives && (
              <div className="mt-3 flex flex-wrap gap-2">
                {report.alternatives.map((alt) => (
                  <Button
                    key={alt}
                    surface="light"
                    variant="secondary"
                    size="sm"
                    onClick={() => onPickAlternative(report.requested, alt)}
                  >
                    + Add {alt}
                  </Button>
                ))}
              </div>
            )}
          </motion.div>
        );
      })}

      {/* Unsupported Modifier Banner(s): Preserve special instruction separately or pick valid */}
      {unsupportedModifiers.map((report) => (
        <motion.div
          key={`${report.menu_item_id}:${report.modifier}`}
          role="alert"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SD_MOTION.card}
          className="rounded-2xl border-2 border-[#B94A48] bg-[#F9E8E8] p-4 text-[#24231F] shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <MessageSquareWarning
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B94A48]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold text-[#6B2321]">
                  Unsupported modifier on {report.item_name}: &ldquo;{report.modifier}&rdquo;
                </p>
                <p className="mt-0.5 text-xs text-[#6B2321]">
                  Not supported by menu — confirm with kitchen before promising.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismissUnsupportedModifier(report)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#6B2321] hover:bg-black/5"
              aria-label={`Skip unsupported modifier ${report.modifier}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              surface="light"
              variant="primary"
              size="sm"
              onClick={() => onKeepSpecialNote(report)}
            >
              Save as Special Note (ask chef)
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
          </div>
        </motion.div>
      ))}

      {/* Unknown Dish Banner */}
      {unknownItems.length > 0 && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-[#D8CFC0] bg-[#EDE6DA] px-4 py-3 text-[#24231F] shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#5E5A50]" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Not found on menu: {unknownItems.join(', ')}</p>
              <p className="text-xs text-[#5E5A50]">
                Not added and not substituted — ask the customer for a menu dish.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissUnknown}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#5E5A50] hover:bg-black/5"
            aria-label="Dismiss unknown dish notice"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Already Started Guard Prompt */}
      {alreadyStartedPrompt && (
        <motion.div
          role="alertdialog"
          aria-labelledby="already-started-title"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SD_MOTION.card}
          className="rounded-2xl border-2 border-[#D97745] bg-[#FDFBF7] p-4 text-[#24231F] shadow-md"
        >
          <p id="already-started-title" className="sd-heading text-sm font-extrabold text-[#24231F]">
            Chef has already started {alreadyStartedPrompt.dishName}
          </p>
          <p className="mt-1 text-xs text-[#5E5A50]">
            Attempting to: {alreadyStartedPrompt.actionLabel}. Ask the chef first or keep it as is?
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button surface="light" variant="primary" onClick={onConfirmAlreadyStarted}>
              Ask Chef &amp; Update
            </Button>
            <Button surface="light" variant="secondary" onClick={onCancelAlreadyStarted}>
              Keep It
            </Button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
