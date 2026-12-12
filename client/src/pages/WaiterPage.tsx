import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, ClipboardList, Send, UtensilsCrossed } from 'lucide-react';
import {
  SMARTDINE_CONFIG,
  type MenuItem,
  type ParseResponse,
  type TicketItemStatus,
  type TicketWithItems,
} from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Notification } from '../components/ui/Notification';
import { SkeletonBlock } from '../components/ui/Skeleton';
import {
  DEMO_UTTERANCE_PRESETS,
  createEmptyTableState,
} from '../data/mockWaiterData';
import { closeTicket, createTicket, parseTranscript, updateTicket } from '../lib/api';
import { playKitchenChime } from '../lib/kitchenSound';
import { useRealtimeSync } from '../lib/realtime';
import { BrowserSpeechProvider } from '../speech/browserSpeech';
import { SarvamSpeechProvider } from '../speech/sarvamSpeech';
import type {
  SpeechInputProvider,
  SttLanguageHint,
  SttProviderId,
} from '../speech/types';
import type {
  AlreadyStartedPrompt,
  ClarificationSession,
  KitchenToast,
  MicState,
  TableOrderState,
  WaiterOrderLine,
} from '../types/waiter';
import { TopBar } from '../components/waiter/TopBar';
import { AlertBanners } from '../components/waiter/AlertBanners';
import { OrderLineCard } from '../components/waiter/OrderLineCard';
import { ModifierPickerSheet } from '../components/waiter/ModifierPickerSheet';
import { TranscriptStrip } from '../components/waiter/TranscriptStrip';
import { QuestionCard } from '../components/waiter/QuestionCard';
import { MicAndActionDock } from '../components/waiter/MicAndActionDock';
import { DemoStateDrawer, type DemoStateTrigger } from '../components/waiter/DemoStateDrawer';
import { WaiterMenuBrowser } from '../components/waiter/WaiterMenuBrowser';

function makeLineId(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function speakQuestion(text: string, isMuted: boolean) {
  if (isMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = SMARTDINE_CONFIG.defaultSttLanguageHint;
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in unsupported browsers
  }
}

function mapServerTicketToTableState(ticket: TicketWithItems): TableOrderState {
  const lines: WaiterOrderLine[] = ticket.items.map((item) => ({
    lineId: item.id,
    menuItemId: item.menu_item_id,
    quantity: item.quantity,
    modifiers: item.modifiers,
    itemStatus: item.item_status,
    changeMarker:
      item.item_status === 'removed'
        ? 'removed'
        : item.is_changed
        ? item.change_note === 'New item'
          ? 'new'
          : 'changed'
        : 'none',
    changeNote: item.change_note ?? undefined,
  }));

  return {
    tableNumber: ticket.table_number,
    ticketStatus: ticket.status,
    revision: ticket.revision,
    hasUnsentEdits: false,
    rawTranscript: ticket.raw_transcript,
    processedSeconds: null,
    lines,
    question: null,
    unavailableItems: [],
    unknownItems: [],
  };
}

function createEmptyDraftsMap(): Record<number, TableOrderState> {
  const map: Record<number, TableOrderState> = {};
  for (const num of SMARTDINE_CONFIG.tableNumbers) {
    map[num] = createEmptyTableState(num);
  }
  return map;
}

const KITCHEN_STATUS_LABEL: Partial<Record<TicketItemStatus, string>> = {
  acknowledged: 'Got it',
  preparing: 'Already started',
  ready: 'Ready for pickup',
  cannot_make: "Can't do",
};

const WORD_TO_TABLE_NUMBER: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

function extractSpokenTableNumber(transcript: string): number | null {
  const match = transcript.match(
    /\btable\s+(?:no\.?\s*|number\s*)?(\d+|one|two|three|four|five|six|seven|eight)\b/i
  );
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const parsed = /^\d+$/.test(raw) ? Number(raw) : WORD_TO_TABLE_NUMBER[raw];
  if (!parsed || !(SMARTDINE_CONFIG.tableNumbers as readonly number[]).includes(parsed)) {
    return null;
  }
  return parsed;
}

export function WaiterPage() {
  const [draftsByTable, setDraftsByTable] =
    useState<Record<number, TableOrderState>>(createEmptyDraftsMap);
  const [pendingEditsByTicketId, setPendingEditsByTicketId] = useState<
    Record<string, TableOrderState>
  >({});
  const [activeTable, setActiveTable] = useState<number>(1);
  const [waiterName] = useState<string>('Karthik');
  const [micState, setMicState] = useState<MicState>('idle');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [errorDiagnostic, setErrorDiagnostic] = useState<string | null>(null);
  const [kitchenToast, setKitchenToast] = useState<KitchenToast | null>(null);
  const [alreadyStartedPrompt, setAlreadyStartedPrompt] = useState<AlreadyStartedPrompt | null>(
    null
  );
  const [modifierPickerLineId, setModifierPickerLineId] = useState<string | null>(null);
  const [showDemoDrawer, setShowDemoDrawer] = useState<boolean>(false);
  const [lastSubmittedTranscript, setLastSubmittedTranscript] = useState<string>(
    DEMO_UTTERANCE_PRESETS[0].transcript
  );
  const [pendingTranscript, setPendingTranscript] = useState<string | null>(null);
  const [pendingProvider, setPendingProvider] = useState<SttProviderId | null>(null);
  const [sttProvider, setSttProvider] = useState<SttProviderId>('sarvam');
  const [languageHint, setLanguageHint] = useState<SttLanguageHint>('unknown');
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [audioLevels, setAudioLevels] = useState<number[]>([]);
  const [canFallbackToBrowser, setCanFallbackToBrowser] = useState<boolean>(false);
  const [activeWaiterTab, setActiveWaiterTab] = useState<'order' | 'menu'>('order');
  const [justSentNotice, setJustSentNotice] = useState<{ id: string; text: string } | null>(null);

  const thinkingTimerRef = useRef<number | null>(null);
  const justSentTimerRef = useRef<number | null>(null);
  const isParsingRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const clarificationSessionRef = useRef<ClarificationSession | null>(null);
  const sarvamProviderRef = useRef<SarvamSpeechProvider | null>(null);
  const browserProviderRef = useRef<BrowserSpeechProvider | null>(null);
  const menuRef = useRef<MenuItem[]>([]);
  const isMutedRef = useRef<boolean>(isMuted);
  isMutedRef.current = isMuted;
  const [revealedAlternatives, setRevealedAlternatives] = useState<Record<string, boolean>>({});

  const handleTicketsUpdated = useCallback(
    (nextTickets: TicketWithItems[], prevTickets: TicketWithItems[]) => {
      if (prevTickets.length === 0) return;

      const prevItemsById = new Map<string, { status: TicketItemStatus; tableNumber: number }>();
      for (const t of prevTickets) {
        for (const item of t.items) {
          prevItemsById.set(item.id, { status: item.item_status, tableNumber: t.table_number });
        }
      }

      for (const ticket of nextTickets) {
        for (const item of ticket.items) {
          const prev = prevItemsById.get(item.id);
          if (prev && prev.status !== item.item_status) {
            const label = KITCHEN_STATUS_LABEL[item.item_status];
            if (label) {
              const dishName =
                menuRef.current.find((m) => m.id === item.menu_item_id)?.name ??
                item.menu_item_id;
              setKitchenToast({
                id: `${item.id}-${item.item_status}-${Date.now()}`,
                tableNumber: ticket.table_number,
                itemName: dishName,
                status: item.item_status,
                message: label,
              });
              playKitchenChime(isMutedRef.current);
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate?.([40, 30, 40]);
              }
            }
          }
        }
      }
    },
    []
  );

  const handleMenuUpdated = useCallback((nextMenu: MenuItem[], prevMenu: MenuItem[]) => {
    if (prevMenu.length === 0) return;
    const prevMap = new Map(prevMenu.map((m) => [m.id, m]));
    for (const item of nextMenu) {
      const prev = prevMap.get(item.id);
      if (prev && prev.available && !item.available) {
        playKitchenChime(isMutedRef.current);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.([40, 30, 40]);
        }
        setKitchenToast({
          id: `unavail-${item.id}-${Date.now()}`,
          tableNumber: activeTable,
          itemName: item.name,
          status: 'cannot_make',
          message: 'Marked unavailable for everyone',
          isMenuBroadcast: true,
        });
      }
    }
  }, [activeTable]);

  const {
    menu,
    tickets,
    loading,
    error: syncError,
    connectionStatus,
    reload,
    refreshTickets,
    applyTicketLocally,
  } = useRealtimeSync({
    channelName: 'smartdine-waiter',
    onTicketsUpdated: handleTicketsUpdated,
    onMenuUpdated: handleMenuUpdated,
  });

  menuRef.current = menu;

  // Initialize SpeechInputProviders (Sarvam Saaras v4 primary + Browser Web Speech fallback)
  const [browserSttSupported, setBrowserSttSupported] = useState<boolean>(false);

  useEffect(() => {
    const sarvam = new SarvamSpeechProvider();
    const browser = new BrowserSpeechProvider();
    sarvamProviderRef.current = sarvam;
    browserProviderRef.current = browser;

    const browserOk = browser.isSupported();
    setBrowserSttSupported(browserOk);
    if (!sarvam.isSupported() && browserOk) {
      setSttProvider('browser');
    }

    const unsubSarvamElapsed = sarvam.onElapsedSeconds((sec) => setRecordingSeconds(sec));
    const unsubSarvamLevels = sarvam.onAudioLevels((levels) => setAudioLevels(levels));
    const unsubSarvamProcessing = sarvam.onProcessingChange((processing) => {
      if (processing) setMicState('thinking');
    });

    const handleTranscript = (result: { transcript: string; provider: SttProviderId }) => {
      setActionError(null);
      setErrorDiagnostic(null);
      setCanFallbackToBrowser(false);
      setPendingTranscript(result.transcript);
      setPendingProvider(result.provider);
      setMicState('idle');
    };

    const handleSpeechError = (err: {
      message: string;
      code: string;
      canFallbackToBrowser: boolean;
      originalErrorName?: string;
      diagnostic?: string;
    }) => {
      setMicState('error');
      setActionError(err.message);
      setErrorDiagnostic(
        err.diagnostic || (err.originalErrorName ? `${err.originalErrorName} (${err.code})` : null)
      );
      setCanFallbackToBrowser(err.canFallbackToBrowser && browser.isSupported());
    };

    const unsubSarvamTranscript = sarvam.onTranscript(handleTranscript);
    const unsubBrowserTranscript = browser.onTranscript(handleTranscript);
    const unsubSarvamErr = sarvam.onError(handleSpeechError);
    const unsubBrowserErr = browser.onError(handleSpeechError);

    return () => {
      unsubSarvamElapsed();
      unsubSarvamLevels();
      unsubSarvamProcessing();
      unsubSarvamTranscript();
      unsubBrowserTranscript();
      unsubSarvamErr();
      unsubBrowserErr();
      sarvam.destroy();
      browser.destroy();
      if (thinkingTimerRef.current) {
        window.clearTimeout(thinkingTimerRef.current);
      }
      if (justSentTimerRef.current) {
        window.clearTimeout(justSentTimerRef.current);
      }
    };
  }, []);

  const getActiveSpeechProvider = useCallback((): SpeechInputProvider | null => {
    return sttProvider === 'sarvam' ? sarvamProviderRef.current : browserProviderRef.current;
  }, [sttProvider]);

  const menuById = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const item of menu) map.set(item.id, item);
    return map;
  }, [menu]);

  const activeTicketByTable = useMemo(() => {
    const map = new Map<number, TicketWithItems>();
    for (const ticket of tickets) {
      if (ticket.status !== 'closed') {
        map.set(ticket.table_number, ticket);
      }
    }
    return map;
  }, [tickets]);

  // Combined table states for the top Table Switcher.
  // Always merge live server statuses/revision onto pending local edits so Chef responses
  // (e.g. "Already started", "Can't do", "Ready") remain visible while waiter edits.
  const tables = useMemo(() => {
    const combined: Record<number, TableOrderState> = {};
    for (const num of SMARTDINE_CONFIG.tableNumbers) {
      const serverTicket = activeTicketByTable.get(num);
      if (serverTicket) {
        const pending = pendingEditsByTicketId[serverTicket.id];
        if (!pending) {
          combined[num] = mapServerTicketToTableState(serverTicket);
        } else {
          const serverItemsById = new Map(serverTicket.items.map((item) => [item.id, item]));
          const syncedLines = pending.lines.map((line) => {
            const serverItem = serverItemsById.get(line.lineId);
            if (!serverItem) return line;
            const waiterMarkedRemoved =
              line.itemStatus === 'removed' && line.changeMarker === 'removed';
            return {
              ...line,
              itemStatus: waiterMarkedRemoved ? 'removed' : serverItem.item_status,
            };
          });
          combined[num] = {
            ...pending,
            ticketStatus: serverTicket.status,
            revision: serverTicket.revision,
            lines: syncedLines,
          };
        }
      } else {
        combined[num] = draftsByTable[num] ?? createEmptyTableState(num);
      }
    }
    return combined;
  }, [activeTicketByTable, draftsByTable, pendingEditsByTicketId]);

  const activeServerTicket = activeTicketByTable.get(activeTable) ?? null;
  const currentTable = tables[activeTable];
  const isSentTicket = Boolean(activeServerTicket);
  const isOffline = connectionStatus === 'offline';

  const updateTableByNumber = useCallback(
    (tableNum: number, updater: (prev: TableOrderState) => TableOrderState) => {
      const serverTicket = activeTicketByTable.get(tableNum) ?? null;
      if (serverTicket) {
        setPendingEditsByTicketId((prevMap) => {
          const base = prevMap[serverTicket.id] ?? mapServerTicketToTableState(serverTicket);
          return {
            ...prevMap,
            [serverTicket.id]: updater(base),
          };
        });
      } else {
        setDraftsByTable((prevMap) => ({
          ...prevMap,
          [tableNum]: updater(prevMap[tableNum] ?? createEmptyTableState(tableNum)),
        }));
      }
    },
    [activeTicketByTable]
  );

  const updateCurrentTable = useCallback(
    (updater: (prev: TableOrderState) => TableOrderState) => {
      updateTableByNumber(activeTable, updater);
    },
    [activeTable, updateTableByNumber]
  );

  const persistTicketUpdate = useCallback(
    async (serverTicket: TicketWithItems, stateToPersist: TableOrderState) => {
      if (isOffline) {
        setActionError('Cannot send while offline. Reconnect first.');
        return;
      }
      if (isSubmittingRef.current) return;

      isSubmittingRef.current = true;
      setActionError(null);
      setIsSubmitting(true);
      try {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const updated = await updateTicket(serverTicket.id, {
          raw_transcript: stateToPersist.rawTranscript,
          already_started_confirmed: Boolean(stateToPersist.alreadyStartedConfirmed),
          items: stateToPersist.lines.map((l) => ({
            ...(uuidRegex.test(l.lineId) ? { id: l.lineId } : {}),
            menu_item_id: l.menuItemId,
            quantity: l.quantity,
            modifiers: l.modifiers,
            item_status: l.itemStatus,
            is_changed: l.changeMarker !== 'none',
            change_note: l.changeNote ?? null,
          })),
        });
        applyTicketLocally(updated);
        setPendingEditsByTicketId((prev) => {
          const next = { ...prev };
          delete next[serverTicket.id];
          return next;
        });

        setJustSentNotice({
          id: `${updated.id}-${updated.revision}`,
          text: `Update sent for Table ${updated.table_number} · Rev ${updated.revision}`,
        });
        if (justSentTimerRef.current) window.clearTimeout(justSentTimerRef.current);
        justSentTimerRef.current = window.setTimeout(() => setJustSentNotice(null), 2800);

        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(40);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to send order update';
        setActionError(message);
        if (/already started/i.test(message)) {
          void refreshTickets();
        }
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [applyTicketLocally, isOffline, refreshTickets]
  );

  const applyParseResult = useCallback(
    (
      transcript: string,
      result: ParseResponse,
      elapsedSec: number,
      overrideBaseLines?: WaiterOrderLine[],
      targetTableNum?: number
    ) => {
      const tableNum = targetTableNum ?? activeTable;
      const targetServerTicket = activeTicketByTable.get(tableNum) ?? null;
      const targetIsSent = Boolean(targetServerTicket);
      const currentSnapshot = tables[tableNum] ?? createEmptyTableState(tableNum);
      const sourceLines = (overrideBaseLines ?? currentSnapshot.lines).map((l) => ({
        ...l,
        modifiers: [...l.modifiers],
      }));

      const findTargetLine = (lines: WaiterOrderLine[], target: string): WaiterOrderLine | undefined => {
        const byExactId = lines.find((l) => l.lineId === target && l.itemStatus !== 'removed');
        if (byExactId) return byExactId;

        const unstartedMatch = lines.find(
          (l) =>
            l.menuItemId === target &&
            !['removed', 'preparing', 'ready', 'cannot_make'].includes(l.itemStatus)
        );
        if (unstartedMatch) return unstartedMatch;

        return lines.find((l) => l.menuItemId === target && l.itemStatus !== 'removed');
      };

      const isOpTargetingPreparing = (
        op: ParseResponse['operations'][number],
        line: WaiterOrderLine | undefined
      ): boolean => {
        if (!line || line.itemStatus !== 'preparing') return false;
        if (op.op === 'remove_item') return true;
        if (op.op === 'update_quantity') return line.quantity !== op.quantity;
        if (op.op === 'add_modifier') return !line.modifiers.includes(op.modifier);
        if (op.op === 'remove_modifier') return line.modifiers.includes(op.modifier);
        return false;
      };

      const immediateOps: ParseResponse['operations'] = [];
      const guardedOps: Array<{
        op: ParseResponse['operations'][number];
        line: WaiterOrderLine;
        summary: string;
      }> = [];

      for (const op of result.operations) {
        if (
          op.op === 'update_quantity' ||
          op.op === 'remove_item' ||
          op.op === 'add_modifier' ||
          op.op === 'remove_modifier'
        ) {
          const matchedLine = findTargetLine(sourceLines, op.target);
          if (matchedLine && isOpTargetingPreparing(op, matchedLine)) {
            const dishName = menuById.get(matchedLine.menuItemId)?.name ?? matchedLine.menuItemId;
            const summary =
              op.op === 'remove_item'
                ? `Remove ${dishName}`
                : op.op === 'update_quantity'
                ? `Change ${dishName} qty to ${op.quantity}`
                : op.op === 'add_modifier'
                ? `Add "${op.modifier}" to ${dishName}`
                : `Remove "${op.modifier}" from ${dishName}`;
            guardedOps.push({ op, line: matchedLine, summary });
            continue;
          }
        }
        immediateOps.push(op);
      }

      const applyOpsToLines = (
        baseLines: WaiterOrderLine[],
        ops: ParseResponse['operations']
      ): { nextLines: WaiterOrderLine[]; touched: boolean } => {
        const nextLines: WaiterOrderLine[] = baseLines.map((l) => ({
          ...l,
          modifiers: [...l.modifiers],
        }));
        let touched = false;

        for (const op of ops) {
          if (op.op === 'add_item') {
            const existing = nextLines.find(
              (l) =>
                l.menuItemId === op.menu_item_id &&
                (l.itemStatus === 'new' || l.itemStatus === 'acknowledged') &&
                l.modifiers.length === op.modifiers.length &&
                op.modifiers.every((m) => l.modifiers.includes(m))
            );
            if (existing) {
              existing.quantity += op.quantity;
              if (targetIsSent && existing.changeMarker === 'none') {
                existing.changeMarker = 'changed';
                existing.changeNote = `Qty ${existing.quantity}`;
              }
            } else {
              nextLines.push({
                lineId: makeLineId(),
                menuItemId: op.menu_item_id,
                quantity: op.quantity,
                modifiers: [...op.modifiers],
                itemStatus: 'new',
                changeMarker: targetIsSent ? 'new' : 'none',
                changeNote: targetIsSent ? 'New item' : undefined,
              });
            }
            touched = true;
          } else if (op.op === 'update_quantity') {
            const target = findTargetLine(nextLines, op.target);
            if (target) {
              target.quantity = op.quantity;
              if (targetIsSent && target.changeMarker === 'none') {
                target.changeMarker = 'changed';
                target.changeNote = `Qty ${op.quantity}`;
              }
              touched = true;
            }
          } else if (op.op === 'remove_item') {
            const target = findTargetLine(nextLines, op.target);
            const idx = target ? nextLines.findIndex((l) => l.lineId === target.lineId) : -1;
            if (idx !== -1) {
              if (targetIsSent) {
                nextLines[idx].itemStatus = 'removed';
                nextLines[idx].changeMarker = 'removed';
                nextLines[idx].changeNote = 'Removed by waiter';
              } else {
                nextLines.splice(idx, 1);
              }
              touched = true;
            }
          } else if (op.op === 'add_modifier') {
            const target = findTargetLine(nextLines, op.target);
            if (target && !target.modifiers.includes(op.modifier)) {
              target.modifiers.push(op.modifier);
              if (targetIsSent && target.changeMarker === 'none') {
                target.changeMarker = 'changed';
                target.changeNote = `+ ${op.modifier}`;
              }
              touched = true;
            }
          } else if (op.op === 'remove_modifier') {
            const target = findTargetLine(nextLines, op.target);
            if (target) {
              target.modifiers = target.modifiers.filter((m) => m !== op.modifier);
              if (targetIsSent && target.changeMarker === 'none') {
                target.changeMarker = 'changed';
                target.changeNote = `- ${op.modifier}`;
              }
              touched = true;
            }
          }
        }

        return { nextLines, touched };
      };

      let nextMicState: MicState = 'idle';
      let spokenPrompt: string | null = null;
      let nextQuestionValue: TableOrderState['question'] = null;

      for (const op of result.operations) {
        if (op.op === 'ask_question' && !nextQuestionValue) {
          nextQuestionValue = {
            question: op.question,
            options: op.options,
            ambiguityType: op.ambiguity_type,
          };
          nextMicState = 'asking';
          spokenPrompt = op.question;
        }
      }

      const { nextLines: immediateLines, touched: immediateTouched } = applyOpsToLines(
        sourceLines,
        immediateOps
      );

      const nextImmediateState: TableOrderState = {
        ...currentSnapshot,
        rawTranscript: transcript,
        processedSeconds: elapsedSec,
        lines: immediateLines,
        hasUnsentEdits: targetIsSent && immediateTouched ? true : currentSnapshot.hasUnsentEdits,
        question: nextQuestionValue,
        unavailableItems: result.unavailable,
        unknownItems: result.unknown,
        unsupportedModifiers: result.unsupported_modifiers ?? [],
      };

      updateTableByNumber(tableNum, () => nextImmediateState);

      if (guardedOps.length > 0) {
        const uniqueDishes = Array.from(
          new Set(
            guardedOps.map(
              (entry) => menuById.get(entry.line.menuItemId)?.name ?? entry.line.menuItemId
            )
          )
        );
        const firstEntry = guardedOps[0];
        setAlreadyStartedPrompt({
          lineId: firstEntry.line.lineId,
          dishName: uniqueDishes.join(' & '),
          actionLabel: guardedOps.map((g) => g.summary).join('; '),
          pendingAction: () => {
            const { nextLines: afterGuardedLines } = applyOpsToLines(
              nextImmediateState.lines,
              guardedOps.map((g) => g.op)
            );
            const confirmedState: TableOrderState = {
              ...nextImmediateState,
              lines: afterGuardedLines,
              hasUnsentEdits: targetIsSent ? true : nextImmediateState.hasUnsentEdits,
              alreadyStartedConfirmed: true,
            };
            updateTableByNumber(tableNum, () => confirmedState);
            if (
              targetServerTicket &&
              !isOffline &&
              !confirmedState.question &&
              (confirmedState.unsupportedModifiers?.length ?? 0) === 0
            ) {
              void persistTicketUpdate(targetServerTicket, confirmedState);
            }
          },
        });
      }

      setMicState(nextMicState);
      if (spokenPrompt) {
        speakQuestion(spokenPrompt, isMuted);
      }
    },
    [
      activeTable,
      activeTicketByTable,
      isMuted,
      isOffline,
      menuById,
      persistTicketUpdate,
      tables,
      updateTableByNumber,
    ]
  );

  const processTranscript = useCallback(
    async (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed || isParsingRef.current) return;

      if (menu.length === 0) {
        setActionError('Menu not loaded from Supabase yet. Retry connection first.');
        return;
      }

      const spokenTable = extractSpokenTableNumber(trimmed);
      const targetTableNum = spokenTable ?? activeTable;
      if (targetTableNum !== activeTable) {
        setActiveTable(targetTableNum);
      }
      const targetTableState = tables[targetTableNum] ?? createEmptyTableState(targetTableNum);

      isParsingRef.current = true;
      setActionError(null);
      setErrorDiagnostic(null);
      setRevealedAlternatives({});
      setLastSubmittedTranscript(trimmed);
      setMicState('thinking');

      const baseLinesSnapshot = targetTableState.lines.map((l) => ({
        ...l,
        modifiers: [...l.modifiers],
      }));

      try {
        const result = await parseTranscript({
          transcript: trimmed,
          table_number: targetTableNum,
          current_draft_or_ticket: baseLinesSnapshot.map((l) => ({
            line_id: l.lineId,
            menu_item_id: l.menuItemId,
            quantity: l.quantity,
            modifiers: l.modifiers,
            item_status: l.itemStatus,
          })),
        });
        const hasQuestion = result.operations.some((op) => op.op === 'ask_question');
        clarificationSessionRef.current = hasQuestion
          ? {
              originalTranscript: trimmed,
              baseLines: baseLinesSnapshot,
              answers: [],
            }
          : null;

        const elapsedSec = Math.max(0.1, Number((result.processed_ms / 1000).toFixed(1)));
        applyParseResult(trimmed, result, elapsedSec, baseLinesSnapshot, targetTableNum);
      } catch (err) {
        setMicState('error');
        setCanFallbackToBrowser(false);
        setActionError(
          err instanceof Error ? err.message : 'Failed to parse order with AI service.'
        );
      } finally {
        isParsingRef.current = false;
      }
    },
    [activeTable, applyParseResult, menu.length, tables]
  );

  const handleMicTap = async () => {
    if (micState === 'thinking') return;

    const provider = getActiveSpeechProvider();
    if (!provider) return;

    if (micState === 'listening') {
      provider.stopListening();
      return;
    }

    setActionError(null);
    setErrorDiagnostic(null);
    setCanFallbackToBrowser(false);
    setRecordingSeconds(0);
    setMicState('listening');

    try {
      await provider.startListening(languageHint);
    } catch (err) {
      setMicState('error');
      setActionError('Could not start microphone capture. Try Browser STT or Type instead.');
      setErrorDiagnostic(
        err instanceof Error ? `${err.name}: ${err.message}` : String(err)
      );
      setCanFallbackToBrowser(sttProvider !== 'browser' && browserSttSupported);
    }
  };

  const handleConfirmParsePending = () => {
    if (!pendingTranscript || !pendingTranscript.trim()) return;
    const text = pendingTranscript.trim();

    // If a clarification question is pending, match spoken/edited answer to an option if applicable
    if (currentTable.question) {
      const matchedOpt = currentTable.question.options.find(
        (opt) =>
          opt.toLowerCase().includes(text.toLowerCase()) ||
          text.toLowerCase().includes(opt.toLowerCase().replace(/\s+dosa$/i, ''))
      );
      if (matchedOpt) {
        setPendingTranscript(null);
        setPendingProvider(null);
        void handleSelectQuestionOption(matchedOpt);
        return;
      }
    }

    setPendingTranscript(null);
    setPendingProvider(null);
    void processTranscript(text);
  };

  const handleCycleLanguageHint = () => {
    const order: SttLanguageHint[] = ['unknown', 'en-IN', 'hi-IN', 'kn-IN'];
    const nextIdx = (order.indexOf(languageHint) + 1) % order.length;
    setLanguageHint(order[nextIdx]);
  };

  const handleToggleSttProvider = () => {
    if (micState === 'listening' || micState === 'thinking') return;
    if (sttProvider === 'sarvam' && browserSttSupported) {
      setSttProvider('browser');
    } else {
      setSttProvider('sarvam');
    }
    setActionError(null);
    setErrorDiagnostic(null);
    setCanFallbackToBrowser(false);
    if (micState === 'error') setMicState('idle');
  };

  const guardStartedItem = (
    line: WaiterOrderLine,
    actionLabel: string,
    computeUpdatedState: (prev: TableOrderState) => TableOrderState
  ) => {
    if (line.itemStatus === 'preparing') {
      const dish = menuById.get(line.menuItemId);
      const targetTableNum = activeTable;
      const serverTicket = activeTicketByTable.get(targetTableNum) ?? null;

      setAlreadyStartedPrompt({
        lineId: line.lineId,
        dishName: dish?.name ?? line.menuItemId,
        actionLabel,
        pendingAction: () => {
          const baseState = tables[targetTableNum] ?? createEmptyTableState(targetTableNum);
          const nextState: TableOrderState = {
            ...computeUpdatedState(baseState),
            alreadyStartedConfirmed: true,
          };
          updateTableByNumber(targetTableNum, () => nextState);
          if (
            serverTicket &&
            !isOffline &&
            !nextState.question &&
            (nextState.unsupportedModifiers?.length ?? 0) === 0
          ) {
            void persistTicketUpdate(serverTicket, nextState);
          }
        },
      });
      return;
    }
    updateCurrentTable(computeUpdatedState);
  };

  const handleIncrement = (lineId: string) => {
    const target = currentTable.lines.find((l) => l.lineId === lineId);
    if (!target) return;

    guardStartedItem(target, `Increase quantity to ${target.quantity + 1}`, (prev) => ({
      ...prev,
      hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === lineId
          ? {
              ...l,
              quantity: l.quantity + 1,
              changeMarker: isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
              changeNote: isSentTicket ? `Qty ${l.quantity + 1}` : l.changeNote,
            }
          : l
      ),
    }));
  };

  const handleDecrement = (line: WaiterOrderLine) => {
    const computeDecrement = (prev: TableOrderState): TableOrderState => {
      if (line.quantity <= 1) {
        if (isSentTicket) {
          return {
            ...prev,
            hasUnsentEdits: true,
            lines: prev.lines.map((l) =>
              l.lineId === line.lineId
                ? {
                    ...l,
                    itemStatus: 'removed',
                    changeMarker: 'removed',
                    changeNote: 'Removed by waiter',
                  }
                : l
            ),
          };
        }
        return {
          ...prev,
          lines: prev.lines.filter((l) => l.lineId !== line.lineId),
        };
      }

      return {
        ...prev,
        hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
        lines: prev.lines.map((l) =>
          l.lineId === line.lineId
            ? {
                ...l,
                quantity: l.quantity - 1,
                changeMarker:
                  isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
                changeNote: isSentTicket ? `Qty ${l.quantity - 1}` : l.changeNote,
              }
            : l
        ),
      };
    };

    if (line.quantity <= 1) {
      guardStartedItem(line, 'Remove item', computeDecrement);
    } else {
      guardStartedItem(line, `Reduce quantity to ${line.quantity - 1}`, computeDecrement);
    }
  };

  const handleRemoveLine = (line: WaiterOrderLine) => {
    guardStartedItem(line, 'Remove item', (prev) => {
      if (isSentTicket) {
        return {
          ...prev,
          hasUnsentEdits: true,
          lines: prev.lines.map((l) =>
            l.lineId === line.lineId
              ? {
                  ...l,
                  itemStatus: 'removed',
                  changeMarker: 'removed',
                  changeNote: 'Removed by waiter',
                }
              : l
          ),
        };
      }
      return {
        ...prev,
        lines: prev.lines.filter((l) => l.lineId !== line.lineId),
      };
    });
  };

  const handleRemoveModifier = (line: WaiterOrderLine, modifier: string) => {
    guardStartedItem(line, `Remove "${modifier}"`, (prev) => ({
      ...prev,
      hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === line.lineId
          ? {
              ...l,
              modifiers: l.modifiers.filter((m) => m !== modifier),
              changeMarker:
                isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
              changeNote: isSentTicket ? `Removed ${modifier}` : l.changeNote,
            }
          : l
      ),
    }));
  };

  const handleToggleModifier = (lineId: string, modifier: string) => {
    const target = currentTable.lines.find((l) => l.lineId === lineId);
    if (!target) return;

    const exists = target.modifiers.includes(modifier);
    if (exists) {
      handleRemoveModifier(target, modifier);
      return;
    }

    guardStartedItem(target, `Add "${modifier}"`, (prev) => ({
      ...prev,
      hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === lineId
          ? {
              ...l,
              modifiers: [...l.modifiers, modifier],
              changeMarker:
                isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
              changeNote: isSentTicket ? `+ ${modifier}` : l.changeNote,
            }
          : l
      ),
    }));
  };

  const handleSelectQuestionOption = async (option: string) => {
    const session = clarificationSessionRef.current;
    const currentQ = currentTable.question;

    if (!session || !currentQ) {
      const matched = menu.find(
        (m) => m.name.toLowerCase() === option.toLowerCase() && m.available
      );
      updateCurrentTable((prev) => {
        const nextLines = [...prev.lines];
        if (matched) {
          nextLines.push({
            lineId: makeLineId(),
            menuItemId: matched.id,
            quantity: 1,
            modifiers: [],
            itemStatus: 'new',
            changeMarker: isSentTicket ? 'new' : 'none',
            changeNote: isSentTicket ? 'New item' : undefined,
          });
        }
        return {
          ...prev,
          question: null,
          lines: nextLines,
          hasUnsentEdits: isSentTicket && Boolean(matched) ? true : prev.hasUnsentEdits,
        };
      });
      setMicState('idle');
      return;
    }

    if (isParsingRef.current) return;
    isParsingRef.current = true;
    setMicState('thinking');
    setActionError(null);

    const nextAnswers = [...session.answers, { question: currentQ.question, answer: option }];
    const clarificationNote = nextAnswers
      .map((a) => `${a.question} -> ${a.answer}`)
      .join('; ');
    const reprocessedTranscript = `${session.originalTranscript} [Clarification: ${clarificationNote}]`;

    try {
      const result = await parseTranscript({
        transcript: reprocessedTranscript,
        table_number: activeTable,
        current_draft_or_ticket: session.baseLines.map((l) => ({
          line_id: l.lineId,
          menu_item_id: l.menuItemId,
          quantity: l.quantity,
          modifiers: l.modifiers,
          item_status: l.itemStatus,
        })),
      });

      const hasAnotherQuestion = result.operations.some((op) => op.op === 'ask_question');
      clarificationSessionRef.current = hasAnotherQuestion
        ? { ...session, answers: nextAnswers }
        : null;

      const elapsedSec = Math.max(0.1, Number((result.processed_ms / 1000).toFixed(1)));
      applyParseResult(session.originalTranscript, result, elapsedSec, session.baseLines);
    } catch (err) {
      setMicState('error');
      setActionError(
        err instanceof Error ? err.message : 'Failed to reprocess clarified order.'
      );
    } finally {
      isParsingRef.current = false;
    }
  };

  const handlePickAlternative = (requested: string, alternativeName: string) => {
    const altItem = menu.find(
      (m) => m.name.toLowerCase() === alternativeName.toLowerCase() && m.available
    );
    updateCurrentTable((prev) => {
      const nextLines = [...prev.lines];
      if (altItem) {
        nextLines.push({
          lineId: makeLineId(),
          menuItemId: altItem.id,
          quantity: 1,
          modifiers: [],
          itemStatus: 'new',
          changeMarker: isSentTicket ? 'new' : 'none',
          changeNote: isSentTicket ? 'New item' : undefined,
        });
      }
      return {
        ...prev,
        lines: nextLines,
        hasUnsentEdits: isSentTicket && Boolean(altItem) ? true : prev.hasUnsentEdits,
        unavailableItems: prev.unavailableItems.filter((u) => u.requested !== requested),
      };
    });
  };

  const handleQuickAddDish = (item: MenuItem) => {
    if (!item.available) return;
    updateCurrentTable((prev) => {
      const existing = prev.lines.find(
        (l) =>
          l.menuItemId === item.id &&
          (l.itemStatus === 'new' || l.itemStatus === 'acknowledged') &&
          l.modifiers.length === 0
      );
      if (existing) {
        return {
          ...prev,
          hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
          lines: prev.lines.map((l) =>
            l.lineId === existing.lineId
              ? {
                  ...l,
                  quantity: l.quantity + 1,
                  changeMarker:
                    isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
                  changeNote: isSentTicket ? `Qty ${l.quantity + 1}` : l.changeNote,
                }
              : l
          ),
        };
      }

      const newLine: WaiterOrderLine = {
        lineId: makeLineId(),
        menuItemId: item.id,
        quantity: 1,
        modifiers: [],
        itemStatus: 'new',
        changeMarker: isSentTicket ? 'new' : 'none',
        changeNote: isSentTicket ? 'New item' : undefined,
      };
      return {
        ...prev,
        hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
        lines: [...prev.lines, newLine],
      };
    });
  };

  const handleQuickDecrementDish = (item: MenuItem) => {
    const editableLine =
      currentTable.lines.find(
        (l) => l.menuItemId === item.id && (l.itemStatus === 'new' || l.itemStatus === 'acknowledged')
      ) ?? currentTable.lines.find((l) => l.menuItemId === item.id && l.itemStatus !== 'removed');
    if (!editableLine) return;
    handleDecrement(editableLine);
  };

  const handleSendToKitchen = async () => {
    if (isOffline) {
      setActionError('Cannot send while offline. Reconnect first.');
      return;
    }
    if (activeServerTicket) {
      await persistTicketUpdate(activeServerTicket, currentTable);
      return;
    }
    if (isSubmittingRef.current) return;

    isSubmittingRef.current = true;
    setActionError(null);
    setIsSubmitting(true);

    try {
      // Create new ticket in Supabase
      const created = await createTicket({
        table_number: activeTable,
        waiter_name: waiterName,
        raw_transcript: currentTable.rawTranscript,
        items: currentTable.lines
          .filter((l) => l.itemStatus !== 'removed')
          .map((l) => ({
            menu_item_id: l.menuItemId,
            quantity: l.quantity,
            modifiers: l.modifiers,
          })),
      });
      applyTicketLocally(created);
      setDraftsByTable((prev) => ({
        ...prev,
        [activeTable]: createEmptyTableState(activeTable),
      }));
      setJustSentNotice({
        id: created.id,
        text: `Sent Table ${created.table_number} to Kitchen (Rev ${created.revision})`,
      });
      if (justSentTimerRef.current) window.clearTimeout(justSentTimerRef.current);
      justSentTimerRef.current = window.setTimeout(() => setJustSentNotice(null), 2800);

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.(40);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send order to Supabase');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClearTable = async () => {
    if (!activeServerTicket) return;
    setActionError(null);
    try {
      await closeTicket(activeServerTicket.id);
      setPendingEditsByTicketId((prev) => {
        const next = { ...prev };
        delete next[activeServerTicket.id];
        return next;
      });
      await refreshTickets();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to clear table');
    }
  };

  const handleDemoStateTrigger = (trigger: DemoStateTrigger) => {
    setActionError(null);
    setAlreadyStartedPrompt(null);

    switch (trigger) {
      case 'empty':
        if (!activeServerTicket) {
          setDraftsByTable((prev) => ({
            ...prev,
            [activeTable]: createEmptyTableState(activeTable),
          }));
        }
        setMicState('idle');
        break;
      case 'listening':
        setMicState('listening');
        break;
      case 'thinking':
        setMicState('thinking');
        break;
      case 'question':
        updateCurrentTable((prev) => ({
          ...prev,
          rawTranscript: 'Two dosa, one no onion',
          processedSeconds: 0.4,
          question: {
            question: 'Which dosa: Masala, Plain, Set, or Rava?',
            options: ['Masala Dosa', 'Plain Dosa', 'Set Dosa', 'Rava Dosa'],
          },
        }));
        setMicState('asking');
        speakQuestion('Which dosa: Masala, Plain, Set, or Rava?', isMuted);
        break;
      case 'unavailable':
        updateCurrentTable((prev) => ({
          ...prev,
          rawTranscript: 'Three filter coffee',
          processedSeconds: 0.3,
          unavailableItems: [
            { requested: 'Filter Coffee', alternatives: ['Tea', 'Badam Milk'] },
          ],
        }));
        setMicState('idle');
        break;
      case 'unknown':
        updateCurrentTable((prev) => ({
          ...prev,
          rawTranscript: 'One paneer pizza',
          processedSeconds: 0.3,
          unknownItems: ['pizza'],
        }));
        setMicState('idle');
        break;
      case 'error':
        setMicState('error');
        setActionError('Microphone heard background noise only. Try again or type instead.');
        break;
    }
  };

  const unsupportedCount = currentTable.unsupportedModifiers?.length ?? 0;
  const activeLines = currentTable.lines.filter((l) => l.itemStatus !== 'removed');
  const hasUnavailableDraftLines =
    !isSentTicket && activeLines.some((l) => menuById.get(l.menuItemId)?.available === false);
  const orderTotal = activeLines.reduce((sum, l) => {
    const item = menuById.get(l.menuItemId);
    return sum + (item ? item.price * l.quantity : 0);
  }, 0);
  const canSend =
    activeLines.length > 0 &&
    currentTable.question === null &&
    unsupportedCount === 0 &&
    !hasUnavailableDraftLines &&
    !isOffline &&
    !isSubmitting;

  const pickerLine = modifierPickerLineId
    ? currentTable.lines.find((l) => l.lineId === modifierPickerLineId) ?? null
    : null;
  const pickerMenuItem = pickerLine ? menuById.get(pickerLine.menuItemId) ?? null : null;

  const combinedError = actionError || syncError;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={SD_MOTION.page}
      className="sd-light-theme min-h-screen bg-[#E8E0D2] sm:py-4"
    >
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-[#F5F0E7] shadow-xl sm:min-h-[calc(100vh-2rem)] sm:overflow-hidden sm:rounded-3xl sm:border sm:border-[#D8CFC0]">
        <TopBar
          tables={tables}
          activeTable={activeTable}
          onSelectTable={(num) => {
            setActiveTable(num);
            setAlreadyStartedPrompt(null);
            setMicState(tables[num].question ? 'asking' : 'idle');
          }}
          connectionStatus={connectionStatus}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
          processedSeconds={currentTable.processedSeconds}
          onOpenDemoLab={() => setShowDemoDrawer(true)}
        />

        {/* Scrollable Order Panel */}
        <main className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {/* Table Header + Sent Ticket Badge */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="sd-heading text-xl font-extrabold tracking-tight text-[#24231F]">
                Table {currentTable.tableNumber}
              </h2>
              <p className="text-xs font-medium text-[#5E5A50]">
                Waiter: {waiterName} · Live Supabase Sync
              </p>
            </div>

            <div className="flex items-center gap-2">
              {isSentTicket ? (
                <>
                  <Badge
                    surface="light"
                    tone={currentTable.ticketStatus === 'ready' ? 'sage' : 'terracotta'}
                  >
                    {currentTable.ticketStatus === 'ready' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {currentTable.ticketStatus === 'ready'
                        ? `Ready · Rev ${currentTable.revision}`
                        : `Sent · Rev ${currentTable.revision}`}
                    </span>
                  </Badge>
                  {currentTable.ticketStatus === 'ready' && (
                    <Button
                      surface="light"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleClearTable()}
                    >
                      Clear
                    </Button>
                  )}
                </>
              ) : (
                <Badge surface="light" tone="muted">
                  Draft
                </Badge>
              )}
              <Link
                to="/"
                className="text-xs font-semibold text-[#5E5A50] underline-offset-2 hover:text-[#24231F] hover:underline"
              >
                Home
              </Link>
            </div>
          </div>

          {/* 1-Handed Workspace Switcher: Order Summary vs Live Menu Quick Add */}
          <div
            role="tablist"
            aria-label="Waiter workspace mode"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#E2DACD] bg-[#EDE5D8] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeWaiterTab === 'order'}
              onClick={() => setActiveWaiterTab('order')}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                activeWaiterTab === 'order'
                  ? 'bg-[#FDFBF7] text-[#24231F] shadow-xs'
                  : 'text-[#5E5A50] hover:text-[#24231F]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5 text-[#D97745]" aria-hidden="true" />
              <span>Order ({activeLines.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeWaiterTab === 'menu'}
              onClick={() => setActiveWaiterTab('menu')}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D97745] ${
                activeWaiterTab === 'menu'
                  ? 'bg-[#FDFBF7] text-[#24231F] shadow-xs'
                  : 'text-[#5E5A50] hover:text-[#24231F]'
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5 text-[#D97745]" aria-hidden="true" />
              <span>Quick Menu ({menu.filter((m) => m.available).length})</span>
            </button>
          </div>

          <AnimatePresence>
            {justSentNotice && (
              <Notification
                key={justSentNotice.id}
                surface="light"
                tone="sage"
                title={justSentNotice.text}
                onDismiss={() => setJustSentNotice(null)}
              />
            )}
          </AnimatePresence>

          {/* Alerts / Kitchen Responses / Unavailable / Unknown / Already Started */}
          <AlertBanners
            isOffline={isOffline}
            onReconnect={() => void reload()}
            errorMessage={combinedError}
            errorTitle={syncError ? 'Supabase Sync Error' : 'Voice / Action Error'}
            errorDiagnostic={!syncError ? errorDiagnostic : null}
            onRetryError={() => {
              if (syncError) {
                void reload();
              } else {
                setActionError(null);
                setErrorDiagnostic(null);
                setCanFallbackToBrowser(false);
                setMicState('idle');
              }
            }}
            onSwitchToBrowserFallback={
              canFallbackToBrowser && sttProvider !== 'browser'
                ? () => {
                    setSttProvider('browser');
                    setActionError(null);
                    setErrorDiagnostic(null);
                    setCanFallbackToBrowser(false);
                    setMicState('idle');
                  }
                : undefined
            }
            onDismissError={() => {
              setActionError(null);
              setErrorDiagnostic(null);
              setCanFallbackToBrowser(false);
              if (micState === 'error') setMicState('idle');
            }}
            unavailableItems={currentTable.unavailableItems}
            revealedAlternatives={revealedAlternatives}
            onRequestAlternatives={(req) =>
              setRevealedAlternatives((prev) => ({ ...prev, [req]: true }))
            }
            onPickAlternative={handlePickAlternative}
            onDismissUnavailable={(req) =>
              updateCurrentTable((prev) => ({
                ...prev,
                unavailableItems: prev.unavailableItems.filter((u) => u.requested !== req),
              }))
            }
            unknownItems={currentTable.unknownItems}
            onDismissUnknown={() =>
              updateCurrentTable((prev) => ({ ...prev, unknownItems: [] }))
            }
            unsupportedModifiers={currentTable.unsupportedModifiers ?? []}
            onKeepSpecialNote={(report) => {
              const noteMod = `Special note: ${report.modifier}`;
              const targetLine = currentTable.lines.find(
                (l) =>
                  l.menuItemId === report.menu_item_id &&
                  l.itemStatus !== 'removed' &&
                  !l.modifiers.includes(noteMod)
              );
              const applyNote = (prev: TableOrderState): TableOrderState => ({
                ...prev,
                hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
                lines: prev.lines.map((l) =>
                  (targetLine ? l.lineId === targetLine.lineId : l.menuItemId === report.menu_item_id) &&
                  l.itemStatus !== 'removed' &&
                  !l.modifiers.includes(noteMod)
                    ? {
                        ...l,
                        modifiers: [...l.modifiers, noteMod],
                        changeMarker:
                          isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
                        changeNote: isSentTicket ? `+ ${noteMod}` : l.changeNote,
                      }
                    : l
                ),
                unsupportedModifiers: (prev.unsupportedModifiers ?? []).filter(
                  (u) => !(u.menu_item_id === report.menu_item_id && u.modifier === report.modifier)
                ),
              });
              if (targetLine) {
                guardStartedItem(targetLine, `Add "${noteMod}"`, applyNote);
              } else {
                updateCurrentTable(applyNote);
              }
            }}
            onUseValidModifier={(report, validMod) => {
              const targetLine = currentTable.lines.find(
                (l) =>
                  l.menuItemId === report.menu_item_id &&
                  l.itemStatus !== 'removed' &&
                  !l.modifiers.includes(validMod)
              );
              const applyMod = (prev: TableOrderState): TableOrderState => ({
                ...prev,
                hasUnsentEdits: isSentTicket ? true : prev.hasUnsentEdits,
                lines: prev.lines.map((l) =>
                  (targetLine ? l.lineId === targetLine.lineId : l.menuItemId === report.menu_item_id) &&
                  l.itemStatus !== 'removed' &&
                  !l.modifiers.includes(validMod)
                    ? {
                        ...l,
                        modifiers: [...l.modifiers, validMod],
                        changeMarker:
                          isSentTicket && l.changeMarker === 'none' ? 'changed' : l.changeMarker,
                        changeNote: isSentTicket ? `+ ${validMod}` : l.changeNote,
                      }
                    : l
                ),
                unsupportedModifiers: (prev.unsupportedModifiers ?? []).filter(
                  (u) => !(u.menu_item_id === report.menu_item_id && u.modifier === report.modifier)
                ),
              });
              if (targetLine) {
                guardStartedItem(targetLine, `Add "${validMod}"`, applyMod);
              } else {
                updateCurrentTable(applyMod);
              }
            }}
            onDismissUnsupportedModifier={(report) =>
              updateCurrentTable((prev) => ({
                ...prev,
                unsupportedModifiers: (prev.unsupportedModifiers ?? []).filter(
                  (u) => !(u.menu_item_id === report.menu_item_id && u.modifier === report.modifier)
                ),
              }))
            }
            kitchenToast={kitchenToast}
            onDismissToast={() => setKitchenToast(null)}
            alreadyStartedPrompt={alreadyStartedPrompt}
            onConfirmAlreadyStarted={() => {
              alreadyStartedPrompt?.pendingAction();
              setAlreadyStartedPrompt(null);
            }}
            onCancelAlreadyStarted={() => setAlreadyStartedPrompt(null)}
          />

          {/* Loading Skeletons or Order Lines or Designed Empty State or Quick Menu Browser */}
          {loading ? (
            <section aria-label="Loading orders" className="space-y-3">
              {[0, 1].map((idx) => (
                <Card key={idx} surface="light" className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-2 flex-1">
                      <SkeletonBlock surface="light" className="h-5 w-40" />
                      <SkeletonBlock surface="light" className="h-3.5 w-24" />
                    </div>
                    <SkeletonBlock surface="light" className="h-11 w-28" />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <SkeletonBlock surface="light" className="h-8 w-20" />
                    <SkeletonBlock surface="light" className="h-8 w-24" />
                  </div>
                </Card>
              ))}
            </section>
          ) : activeWaiterTab === 'menu' ? (
            <WaiterMenuBrowser
              menu={menu}
              orderLines={currentTable.lines}
              onAddDish={handleQuickAddDish}
              onDecrementDish={handleQuickDecrementDish}
            />
          ) : currentTable.lines.length === 0 ? (
            <Card
              surface="light"
              animateIn
              className="border-dashed border-[#CFC6B7] p-8 text-center"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F7E8DF] text-[#D97745]">
                <ClipboardList className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="sd-heading mt-3 text-base font-extrabold text-[#24231F]">
                Table {currentTable.tableNumber} has no items yet
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5E5A50]">
                Tap the microphone below or use{' '}
                <strong className="text-[#24231F]">Type instead</strong> /{' '}
                <strong className="text-[#24231F]">Demo</strong> to build an order and send it to
                the kitchen.
              </p>
            </Card>
          ) : (
            <section aria-label="Current order lines" className="space-y-3">
              <AnimatePresence initial={false}>
                {currentTable.lines.map((line) => {
                  const item = menuById.get(line.menuItemId);
                  if (!item) return null;
                  return (
                    <OrderLineCard
                      key={line.lineId}
                      line={line}
                      menuItem={item}
                      onIncrement={() => handleIncrement(line.lineId)}
                      onDecrement={() => handleDecrement(line)}
                      onRemoveLine={() => handleRemoveLine(line)}
                      onRemoveModifier={(mod) => handleRemoveModifier(line, mod)}
                      onOpenModifierPicker={() => setModifierPickerLineId(line.lineId)}
                    />
                  );
                })}
              </AnimatePresence>
            </section>
          )}

          {/* Editable Transcript Review / Status Strip */}
          <TranscriptStrip
            lastParsedTranscript={currentTable.rawTranscript}
            pendingTranscript={pendingTranscript}
            pendingProvider={pendingProvider}
            onChangePendingTranscript={(val) => setPendingTranscript(val)}
            onConfirmParsePending={handleConfirmParsePending}
            onDiscardPending={() => {
              setPendingTranscript(null);
              setPendingProvider(null);
            }}
            isListening={micState === 'listening'}
            isTranscribing={micState === 'thinking' && pendingTranscript === null}
            sttProvider={sttProvider}
            onToggleSttProvider={handleToggleSttProvider}
            browserSttSupported={browserSttSupported}
            languageHint={languageHint}
            onCycleLanguageHint={handleCycleLanguageHint}
          />

          {/* Clarification Question Card above the mic */}
          <AnimatePresence>
            {currentTable.question && (
              <QuestionCard
                questionState={currentTable.question}
                onSelectOption={(opt) => void handleSelectQuestionOption(opt)}
                onEditTranscript={() => {
                  const textToEdit =
                    clarificationSessionRef.current?.originalTranscript ||
                    currentTable.rawTranscript;
                  clarificationSessionRef.current = null;
                  setPendingTranscript(textToEdit);
                  setPendingProvider(null);
                  updateCurrentTable((prev) => ({ ...prev, question: null }));
                  setMicState('idle');
                }}
                onDismiss={() => {
                  clarificationSessionRef.current = null;
                  updateCurrentTable((prev) => ({ ...prev, question: null }));
                  setMicState('idle');
                }}
              />
            )}
          </AnimatePresence>
        </main>

        {/* Sticky Bottom Mic & Send Dock */}
        <MicAndActionDock
          micState={micState}
          sttProvider={sttProvider}
          recordingSeconds={recordingSeconds}
          audioLevels={audioLevels}
          onMicTap={() => void handleMicTap()}
          onSubmitTypedText={processTranscript}
          canSend={canSend}
          hasQuestionPending={
            currentTable.question !== null || unsupportedCount > 0 || hasUnavailableDraftLines
          }
          ticketStatus={currentTable.ticketStatus}
          revision={currentTable.revision}
          hasUnsentEdits={currentTable.hasUnsentEdits}
          activeLineCount={activeLines.length}
          orderTotal={orderTotal}
          currencySymbol={SMARTDINE_CONFIG.currencySymbol}
          onSendToKitchen={() => void handleSendToKitchen()}
        />

        {/* "+ modifier" Picker Bottom Sheet */}
        <AnimatePresence>
          {pickerLine && pickerMenuItem && (
            <ModifierPickerSheet
              menuItem={pickerMenuItem}
              activeModifiers={pickerLine.modifiers}
              onToggleModifier={(mod) => handleToggleModifier(pickerLine.lineId, mod)}
              onClose={() => setModifierPickerLineId(null)}
            />
          )}
        </AnimatePresence>

        {/* Demo Utterances & Input State Tester Drawer */}
        <AnimatePresence>
          {showDemoDrawer && (
            <DemoStateDrawer
              onClose={() => setShowDemoDrawer(false)}
              onRunPresetUtterance={processTranscript}
              onTriggerState={handleDemoStateTrigger}
            />
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
