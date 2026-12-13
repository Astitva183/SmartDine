import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VoiceBackdrop } from '../components/ui/Backdrops';
import { AnimatePresence, motion } from 'motion/react';
import { UtensilsCrossed } from 'lucide-react';
import {
  SMARTDINE_CONFIG,
  type MenuItem,
  type ParseResponse,
  type TicketItemStatus,
  type TicketWithItems,
  type UnsupportedModifierReport,
} from '@smartdine/shared';
import { SD_MOTION } from '../design-system/tokens';
import { Button } from '../components/ui/Button';
import { Notification } from '../components/ui/Notification';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { createEmptyTableState } from '../data/mockWaiterData';
import { ApiError, closeTicket, createTicket, fetchHealth, parseTranscript, updateTicket } from '../lib/api';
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
import {
  AcousticMotionGraphic,
  AmbientAura,
  TypewriterText,
} from '../components/ui/MotionPrimitives';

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

const SPOKEN_OPTION_NUMBERS: Record<string, string> = {
  a: '1',
  an: '1',
  one: '1',
  ek: '1',
  ondu: '1',
  two: '2',
  do: '2',
  eradu: '2',
  three: '3',
  teen: '3',
  mooru: '3',
  four: '4',
  char: '4',
  naalku: '4',
  five: '5',
  paanch: '5',
  aidu: '5',
};

function matchQuestionOption(text: string, options: string[]): string | undefined {
  const lower = text.trim().toLowerCase();
  if (!lower) return undefined;

  const direct = options.find(
    (opt) =>
      opt.toLowerCase().includes(lower) ||
      lower.includes(opt.toLowerCase().replace(/\s+dosa$/i, ''))
  );
  if (direct) return direct;

  for (const token of lower.split(/\s+/)) {
    const mappedNum = SPOKEN_OPTION_NUMBERS[token];
    if (mappedNum && options.includes(mappedNum)) {
      return mappedNum;
    }
  }
  return undefined;
}

function markLineChanged(
  line: WaiterOrderLine,
  isSent: boolean,
  changeNote: string
): WaiterOrderLine {
  return {
    ...line,
    changeMarker: isSent && line.changeMarker === 'none' ? 'changed' : line.changeMarker,
    changeNote: isSent ? changeNote : line.changeNote,
  };
}

function mergeServerItemStatuses(
  lines: WaiterOrderLine[],
  serverTicket: TicketWithItems | null
): WaiterOrderLine[] {
  if (!serverTicket) return lines;
  const serverItemsById = new Map(serverTicket.items.map((item) => [item.id, item]));
  return lines.map((line) => {
    const serverItem = serverItemsById.get(line.lineId);
    if (!serverItem) return line;
    const waiterMarkedRemoved =
      line.itemStatus === 'removed' && line.changeMarker === 'removed';
    return {
      ...line,
      itemStatus: waiterMarkedRemoved ? 'removed' : serverItem.item_status,
    };
  });
}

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
  const [pendingTranscript, setPendingTranscript] = useState<string | null>(null);
  const [pendingProvider, setPendingProvider] = useState<SttProviderId | null>(null);
  const [sttProvider, setSttProvider] = useState<SttProviderId>('sarvam');
  const [languageHint, setLanguageHint] = useState<SttLanguageHint>('unknown');
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [canFallbackToBrowser, setCanFallbackToBrowser] = useState<boolean>(false);
  const [activeWaiterTab, setActiveWaiterTab] = useState<'order' | 'menu'>('order');
  const [justSentNotice, setJustSentNotice] = useState<{ id: string; text: string } | null>(null);
  const [sendPulse, setSendPulse] = useState<number>(0);

  const mountedRef = useRef<boolean>(true);
  const justSentTimerRef = useRef<number | null>(null);
  const kitchenToastTimerRef = useRef<number | null>(null);
  const isParsingRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const micPromptPendingRef = useRef<boolean>(false);
  const userChoseSttRef = useRef<boolean>(false);
  const initialTicketsSyncedRef = useRef<boolean>(false);
  const clarificationSessionsRef = useRef<Record<number, ClarificationSession>>({});
  const sarvamProviderRef = useRef<SarvamSpeechProvider | null>(null);
  const browserProviderRef = useRef<BrowserSpeechProvider | null>(null);
  const audioLevelSubscribersRef = useRef<Set<(levels: number[]) => void>>(new Set());
  const backdropLevelSubscribersRef = useRef<Set<(avg: number) => void>>(new Set());
  const menuRef = useRef<MenuItem[]>([]);
  const isMutedRef = useRef<boolean>(isMuted);
  isMutedRef.current = isMuted;
  const activeTableRef = useRef<number>(activeTable);
  activeTableRef.current = activeTable;
  const micStateRef = useRef<MicState>(micState);
  micStateRef.current = micState;
  const tablesRef = useRef<Record<number, TableOrderState>>({});
  const activeTicketByTableRef = useRef<Map<number, TicketWithItems>>(new Map());
  const [revealedAlternatives, setRevealedAlternatives] = useState<Record<string, boolean>>({});

  const showKitchenToast = useCallback((toast: KitchenToast) => {
    setKitchenToast(toast);
    if (kitchenToastTimerRef.current) {
      window.clearTimeout(kitchenToastTimerRef.current);
      kitchenToastTimerRef.current = null;
    }
    if (!toast.isMenuBroadcast && toast.status !== 'cannot_make') {
      kitchenToastTimerRef.current = window.setTimeout(() => {
        setKitchenToast((prev) => (prev?.id === toast.id ? null : prev));
      }, 5500);
    }
  }, []);

  const handleTicketsUpdated = useCallback(
    (nextTickets: TicketWithItems[], prevTickets: TicketWithItems[]) => {
      if (!initialTicketsSyncedRef.current) {
        initialTicketsSyncedRef.current = true;
        return;
      }

      const prevItemsById = new Map<string, { status: TicketItemStatus; tableNumber: number }>();
      for (const t of prevTickets) {
        for (const item of t.items) {
          prevItemsById.set(item.id, { status: item.item_status, tableNumber: t.table_number });
        }
      }

      const changes: Array<{
        id: string;
        tableNumber: number;
        dishName: string;
        status: TicketItemStatus;
        label: string;
      }> = [];

      for (const ticket of nextTickets) {
        for (const item of ticket.items) {
          const prev = prevItemsById.get(item.id);
          if (prev && prev.status !== item.item_status) {
            const label = KITCHEN_STATUS_LABEL[item.item_status];
            if (label) {
              const dishName =
                menuRef.current.find((m) => m.id === item.menu_item_id)?.name ??
                item.menu_item_id;
              changes.push({
                id: `${item.id}-${item.item_status}`,
                tableNumber: ticket.table_number,
                dishName,
                status: item.item_status,
                label,
              });
            }
          }
        }
      }

      if (changes.length === 0) return;

      const latest = changes[changes.length - 1];
      const sameTableSameStatus =
        changes.length > 1 &&
        changes.every(
          (c) => c.tableNumber === latest.tableNumber && c.status === latest.status
        );

      showKitchenToast({
        id: `${latest.id}-${Date.now()}`,
        tableNumber: latest.tableNumber,
        itemName: sameTableSameStatus ? `${changes.length} dishes` : latest.dishName,
        status: latest.status,
        message: latest.label,
      });
      playKitchenChime(isMutedRef.current);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.([40, 30, 40]);
      }
    },
    [showKitchenToast]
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
        showKitchenToast({
          id: `unavail-${item.id}-${Date.now()}`,
          tableNumber: activeTableRef.current,
          itemName: item.name,
          status: 'cannot_make',
          message: 'Marked unavailable for everyone',
          isMenuBroadcast: true,
        });
      }
    }
  }, [showKitchenToast]);

  const {
    menu,
    tickets,
    loading,
    error: syncError,
    connectionStatus,
    reload,
    refreshTickets,
    applyTicketLocally,
    removeTicketLocally,
  } = useRealtimeSync({
    channelName: 'smartdine-waiter',
    onTicketsUpdated: handleTicketsUpdated,
    onMenuUpdated: handleMenuUpdated,
  });

  menuRef.current = menu;

  // Initialize SpeechInputProviders (Sarvam Saaras v4 primary + Browser Web Speech fallback)
  const [browserSttSupported, setBrowserSttSupported] = useState<boolean>(false);

  useEffect(() => {
    mountedRef.current = true;
    const sarvam = new SarvamSpeechProvider();
    const browser = new BrowserSpeechProvider();
    sarvamProviderRef.current = sarvam;
    browserProviderRef.current = browser;

    const browserOk = browser.isSupported();
    setBrowserSttSupported(browserOk);
    if (!sarvam.isSupported() && browserOk) {
      setSttProvider('browser');
    }

    const healthController = new AbortController();
    void fetchHealth(healthController.signal)
      .then((health) => {
        if (
          healthController.signal.aborted ||
          userChoseSttRef.current ||
          micStateRef.current !== 'idle'
        ) {
          return;
        }
        const serverCanUseSarvam = health.sttProvider === 'sarvam' && health.sarvamConfigured !== false;
        if (!serverCanUseSarvam && browserOk) {
          setSttProvider('browser');
        }
      })
      .catch(() => {
        // Keep default provider when health check is unreachable
      });

    const unsubSarvamElapsed = sarvam.onElapsedSeconds((sec) => setRecordingSeconds(sec));
    const unsubSarvamLevels = sarvam.onAudioLevels((levels) => {
      audioLevelSubscribersRef.current.forEach((cb) => cb(levels));
      if (backdropLevelSubscribersRef.current.size > 0) {
        const avg =
          levels.length > 0 ? levels.reduce((a, b) => a + b, 0) / levels.length : 0;
        backdropLevelSubscribersRef.current.forEach((cb) => cb(avg));
      }
    });
    const unsubSarvamProcessing = sarvam.onProcessingChange((processing) => {
      if (processing) setMicState('thinking');
    });

    const handleTranscript = (result: { transcript: string; provider: SttProviderId }) => {
      if (!mountedRef.current) return;
      micPromptPendingRef.current = false;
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
      if (!mountedRef.current) return;
      micPromptPendingRef.current = false;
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
      mountedRef.current = false;
      healthController.abort();
      unsubSarvamElapsed();
      unsubSarvamLevels();
      unsubSarvamProcessing();
      unsubSarvamTranscript();
      unsubBrowserTranscript();
      unsubSarvamErr();
      unsubBrowserErr();
      sarvam.destroy();
      browser.destroy();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (justSentTimerRef.current) {
        window.clearTimeout(justSentTimerRef.current);
      }
      if (kitchenToastTimerRef.current) {
        window.clearTimeout(kitchenToastTimerRef.current);
      }
    };
  }, []);

  const subscribeAudioLevels = useCallback((listener: (levels: number[]) => void) => {
    audioLevelSubscribersRef.current.add(listener);
    return () => {
      audioLevelSubscribersRef.current.delete(listener);
    };
  }, []);

  const subscribeBackdropLevel = useCallback((listener: (avg: number) => void) => {
    backdropLevelSubscribersRef.current.add(listener);
    return () => {
      backdropLevelSubscribersRef.current.delete(listener);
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
  activeTicketByTableRef.current = activeTicketByTable;

  // Prune pending local edits when tickets are closed remotely (e.g. cleared by chef)
  useEffect(() => {
    const activeIds = new Set(tickets.filter((t) => t.status !== 'closed').map((t) => t.id));
    setPendingEditsByTicketId((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((id) => activeIds.has(id))) return prev;
      const next: Record<string, TableOrderState> = {};
      for (const id of keys) {
        if (activeIds.has(id)) next[id] = prev[id];
      }
      return next;
    });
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
          combined[num] = {
            ...pending,
            ticketStatus: serverTicket.status,
            revision: serverTicket.revision,
            lines: mergeServerItemStatuses(pending.lines, serverTicket),
          };
        }
      } else {
        combined[num] = draftsByTable[num] ?? createEmptyTableState(num);
      }
    }
    return combined;
  }, [activeTicketByTable, draftsByTable, pendingEditsByTicketId]);
  tablesRef.current = tables;

  const activeServerTicket = activeTicketByTable.get(activeTable) ?? null;
  const currentTable = tables[activeTable];
  const isSentTicket = Boolean(activeServerTicket);
  const isOffline = connectionStatus === 'offline';
  const isOfflineRef = useRef<boolean>(isOffline);
  isOfflineRef.current = isOffline;

  const updateTableByNumber = useCallback(
    (tableNum: number, updater: (prev: TableOrderState) => TableOrderState) => {
      const serverTicket = activeTicketByTableRef.current.get(tableNum) ?? null;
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
    []
  );

  const updateCurrentTable = useCallback(
    (updater: (prev: TableOrderState) => TableOrderState) => {
      updateTableByNumber(activeTable, updater);
    },
    [activeTable, updateTableByNumber]
  );

  const notifySendSuccess = useCallback((noticeId: string, text: string) => {
    setJustSentNotice({ id: noticeId, text });
    setSendPulse((n) => n + 1);
    if (justSentTimerRef.current) window.clearTimeout(justSentTimerRef.current);
    justSentTimerRef.current = window.setTimeout(() => setJustSentNotice(null), 2800);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate?.(40);
    }
  }, []);

  const persistTicketUpdate = useCallback(
    async (serverTicket: TicketWithItems, stateToPersist: TableOrderState) => {
      if (isOfflineRef.current) {
        setActionError("You're offline, so nothing was sent. Reconnect, then send again.");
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

        notifySendSuccess(
          `${updated.id}-${updated.revision}`,
          `Update sent for table ${updated.table_number} (rev ${updated.revision})`
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to send order update';
        const isAlreadyStartedConflict =
          (err instanceof ApiError && err.code === 'ALREADY_STARTED') ||
          /already started/i.test(message);
        if (isAlreadyStartedConflict) {
          void refreshTickets();
          const dishMatch = message.match(/already started\s+(.+?)\./i)?.[1] ?? 'an item';
          setAlreadyStartedPrompt({
            lineId: serverTicket.id,
            dishName: dishMatch,
            actionLabel: 'Send pending changes to the kitchen',
            pendingAction: () => {
              const latestTicket =
                activeTicketByTableRef.current.get(stateToPersist.tableNumber) ?? serverTicket;
              const latestState =
                tablesRef.current[stateToPersist.tableNumber] ?? stateToPersist;
              const confirmedState: TableOrderState = {
                ...latestState,
                alreadyStartedConfirmed: true,
              };
              updateTableByNumber(stateToPersist.tableNumber, () => confirmedState);
              void persistTicketUpdate(latestTicket, confirmedState);
            },
          });
        } else {
          setActionError(message);
        }
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [applyTicketLocally, notifySendSuccess, refreshTickets, updateTableByNumber]
  );

  const applyParseResult = useCallback(
    (
      transcript: string,
      result: ParseResponse,
      elapsedSec: number,
      overrideBaseLines?: WaiterOrderLine[],
      targetTableNum?: number
    ) => {
      const tableNum = targetTableNum ?? activeTableRef.current;
      const targetServerTicket = activeTicketByTableRef.current.get(tableNum) ?? null;
      const targetIsSent = Boolean(targetServerTicket);
      const currentSnapshot = tablesRef.current[tableNum] ?? createEmptyTableState(tableNum);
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
        if (op.op === 'add_modifier') {
          const modLower = op.modifier.toLowerCase();
          return !line.modifiers.some((m) => m.toLowerCase() === modLower);
        }
        if (op.op === 'remove_modifier') {
          const modLower = op.modifier.toLowerCase();
          return line.modifiers.some((m) => m.toLowerCase() === modLower);
        }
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
            const existingIdx = nextLines.findIndex(
              (l) =>
                l.menuItemId === op.menu_item_id &&
                (l.itemStatus === 'new' || l.itemStatus === 'acknowledged') &&
                l.modifiers.length === op.modifiers.length &&
                op.modifiers.every((m) =>
                  l.modifiers.some((lm) => lm.toLowerCase() === m.toLowerCase())
                )
            );
            if (existingIdx !== -1) {
              const existing = nextLines[existingIdx];
              const nextQty = existing.quantity + op.quantity;
              nextLines[existingIdx] = markLineChanged(
                { ...existing, quantity: nextQty },
                targetIsSent,
                `Qty ${nextQty}`
              );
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
            if (target && target.quantity !== op.quantity) {
              Object.assign(
                target,
                markLineChanged(
                  { ...target, quantity: op.quantity },
                  targetIsSent,
                  `Qty ${op.quantity}`
                )
              );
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
            const opModLower = op.modifier.toLowerCase();
            if (target && !target.modifiers.some((m) => m.toLowerCase() === opModLower)) {
              Object.assign(
                target,
                markLineChanged(
                  { ...target, modifiers: [...target.modifiers, op.modifier] },
                  targetIsSent,
                  `+ ${op.modifier}`
                )
              );
              touched = true;
            }
          } else if (op.op === 'remove_modifier') {
            const target = findTargetLine(nextLines, op.target);
            if (target) {
              const opModLower = op.modifier.toLowerCase();
              const filteredMods = target.modifiers.filter(
                (m) => m.toLowerCase() !== opModLower
              );
              if (filteredMods.length < target.modifiers.length) {
                Object.assign(
                  target,
                  markLineChanged(
                    { ...target, modifiers: filteredMods },
                    targetIsSent,
                    `- ${op.modifier}`
                  )
                );
                touched = true;
              }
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
        setModifierPickerLineId(null);
        setAlreadyStartedPrompt({
          lineId: firstEntry.line.lineId,
          dishName: uniqueDishes.join(' & '),
          actionLabel: guardedOps.map((g) => g.summary).join('; '),
          pendingAction: () => {
            const latestTicket = activeTicketByTableRef.current.get(tableNum) ?? null;
            const latestState = tablesRef.current[tableNum] ?? nextImmediateState;
            const { nextLines: afterGuardedLines } = applyOpsToLines(
              latestState.lines,
              guardedOps.map((g) => g.op)
            );
            const confirmedState: TableOrderState = {
              ...latestState,
              lines: afterGuardedLines,
              hasUnsentEdits: latestTicket ? true : latestState.hasUnsentEdits,
              alreadyStartedConfirmed: true,
            };
            updateTableByNumber(tableNum, () => confirmedState);
            if (
              latestTicket &&
              !isOfflineRef.current &&
              !confirmedState.question &&
              (confirmedState.unsupportedModifiers?.length ?? 0) === 0
            ) {
              void persistTicketUpdate(latestTicket, confirmedState);
            }
          },
        });
      }

      setMicState(nextMicState);
      if (spokenPrompt) {
        speakQuestion(spokenPrompt, isMutedRef.current);
      }
    },
    [menuById, persistTicketUpdate, updateTableByNumber]
  );

  const processTranscript = useCallback(
    async (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed || isParsingRef.current) return;

      if (menu.length === 0) {
        setActionError("The menu hasn't loaded yet. Tap Retry to reconnect.");
        return;
      }

      if (micStateRef.current === 'listening') {
        const provider = getActiveSpeechProvider();
        if (provider?.cancelListening) {
          provider.cancelListening();
        } else {
          provider?.stopListening();
        }
      }

      const spokenTable = extractSpokenTableNumber(trimmed);
      const currentActive = activeTableRef.current;
      const targetTableNum = spokenTable ?? currentActive;
      if (targetTableNum !== currentActive) {
        setActiveTable(targetTableNum);
      }
      const targetTableState =
        tablesRef.current[targetTableNum] ?? createEmptyTableState(targetTableNum);

      isParsingRef.current = true;
      setActionError(null);
      setErrorDiagnostic(null);
      setRevealedAlternatives({});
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
        if (!mountedRef.current) return;
        const hasQuestion = result.operations.some((op) => op.op === 'ask_question');
        if (hasQuestion) {
          clarificationSessionsRef.current[targetTableNum] = {
            tableNumber: targetTableNum,
            originalTranscript: trimmed,
            baseLines: baseLinesSnapshot,
            answers: [],
          };
        } else {
          delete clarificationSessionsRef.current[targetTableNum];
        }

        const elapsedSec = Math.max(0.1, Number((result.processed_ms / 1000).toFixed(1)));
        applyParseResult(trimmed, result, elapsedSec, baseLinesSnapshot, targetTableNum);
      } catch (err) {
        if (!mountedRef.current) return;
        setMicState('error');
        setCanFallbackToBrowser(false);
        setActionError(
          err instanceof Error ? err.message : 'Failed to parse order with AI service.'
        );
      } finally {
        isParsingRef.current = false;
      }
    },
    [applyParseResult, getActiveSpeechProvider, menu.length]
  );

  const handleMicTap = async () => {
    if (micState === 'thinking') return;

    const provider = getActiveSpeechProvider();
    if (!provider) return;

    if (micState === 'listening') {
      if (micPromptPendingRef.current) {
        micPromptPendingRef.current = false;
        if (provider.cancelListening) {
          provider.cancelListening();
        } else {
          provider.stopListening();
        }
        setMicState(currentTable.question ? 'asking' : 'idle');
      } else {
        provider.stopListening();
      }
      return;
    }

    setActionError(null);
    setErrorDiagnostic(null);
    setCanFallbackToBrowser(false);
    setRecordingSeconds(0);
    setMicState('listening');
    micPromptPendingRef.current = true;

    try {
      await provider.startListening(languageHint);
    } catch (err) {
      setMicState('error');
      setActionError("The mic didn't start. Switch to browser speech, or type the order.");
      setErrorDiagnostic(
        err instanceof Error ? `${err.name}: ${err.message}` : String(err)
      );
      setCanFallbackToBrowser(sttProvider !== 'browser' && browserSttSupported);
    } finally {
      micPromptPendingRef.current = false;
    }
  };

  const handleConfirmParsePending = () => {
    if (!pendingTranscript || !pendingTranscript.trim()) return;
    const text = pendingTranscript.trim();

    // If a clarification question is pending, match spoken/edited answer to an option if applicable
    if (currentTable.question) {
      const matchedOpt = matchQuestionOption(text, currentTable.question.options);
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
    userChoseSttRef.current = true;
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
      const targetTableNum = activeTableRef.current;

      setModifierPickerLineId(null);
      setAlreadyStartedPrompt({
        lineId: line.lineId,
        dishName: dish?.name ?? line.menuItemId,
        actionLabel,
        pendingAction: () => {
          const latestTicket = activeTicketByTableRef.current.get(targetTableNum) ?? null;
          const baseState = tablesRef.current[targetTableNum] ?? createEmptyTableState(targetTableNum);
          const nextState: TableOrderState = {
            ...computeUpdatedState(baseState),
            alreadyStartedConfirmed: true,
          };
          updateTableByNumber(targetTableNum, () => nextState);
          if (
            latestTicket &&
            !isOfflineRef.current &&
            !nextState.question &&
            (nextState.unsupportedModifiers?.length ?? 0) === 0
          ) {
            void persistTicketUpdate(latestTicket, nextState);
          }
        },
      });
      return;
    }
    updateCurrentTable(computeUpdatedState);
  };

  const applyUnsupportedModifierChoice = (
    report: UnsupportedModifierReport,
    nextModifier: string,
    splitSingleUnit = report.quantity === 1
  ) => {
    const nextModLower = nextModifier.toLowerCase();
    const tableNum = activeTableRef.current;
    const tableSent = Boolean(activeTicketByTableRef.current.get(tableNum));
    const currentLines = tablesRef.current[tableNum]?.lines ?? currentTable.lines;
    const targetLine = currentLines.find(
      (l) =>
        l.menuItemId === report.menu_item_id &&
        l.itemStatus !== 'removed' &&
        !l.modifiers.some((m) => m.toLowerCase() === nextModLower)
    );
    const shouldSplit = Boolean(splitSingleUnit && targetLine && targetLine.quantity > 1);

    const applyChoice = (prev: TableOrderState): TableOrderState => {
      let nextLines: WaiterOrderLine[];
      if (targetLine && shouldSplit) {
        const splitLine: WaiterOrderLine = {
          lineId: makeLineId(),
          menuItemId: targetLine.menuItemId,
          quantity: 1,
          modifiers: [...targetLine.modifiers, nextModifier],
          itemStatus: 'new',
          changeMarker: tableSent ? 'new' : 'none',
          changeNote: tableSent ? 'New item' : undefined,
        };
        nextLines = prev.lines.flatMap((l) =>
          l.lineId === targetLine.lineId
            ? [
                markLineChanged(
                  { ...l, quantity: l.quantity - 1 },
                  tableSent,
                  `Qty ${l.quantity - 1}`
                ),
                splitLine,
              ]
            : [l]
        );
      } else {
        nextLines = prev.lines.map((l) =>
          (targetLine ? l.lineId === targetLine.lineId : l.menuItemId === report.menu_item_id) &&
          l.itemStatus !== 'removed' &&
          !l.modifiers.some((m) => m.toLowerCase() === nextModLower)
            ? markLineChanged(
                { ...l, modifiers: [...l.modifiers, nextModifier] },
                tableSent,
                `+ ${nextModifier}`
              )
            : l
        );
      }

      return {
        ...prev,
        hasUnsentEdits: tableSent ? true : prev.hasUnsentEdits,
        lines: nextLines,
        unsupportedModifiers: (prev.unsupportedModifiers ?? []).filter(
          (u) => !(u.menu_item_id === report.menu_item_id && u.modifier === report.modifier)
        ),
      };
    };

    if (targetLine) {
      guardStartedItem(
        targetLine,
        shouldSplit ? `Split 1 with "${nextModifier}"` : `Add "${nextModifier}"`,
        applyChoice
      );
    } else {
      updateCurrentTable(applyChoice);
    }
  };

  const handleIncrement = (lineId: string) => {
    const tableNum = activeTableRef.current;
    const target = tablesRef.current[tableNum]?.lines.find((l) => l.lineId === lineId);
    if (!target) return;

    const tableSent = Boolean(activeTicketByTableRef.current.get(tableNum));
    guardStartedItem(target, `Increase quantity to ${target.quantity + 1}`, (prev) => ({
      ...prev,
      hasUnsentEdits: tableSent ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === lineId
          ? markLineChanged({ ...l, quantity: l.quantity + 1 }, tableSent, `Qty ${l.quantity + 1}`)
          : l
      ),
    }));
  };

  const handleDecrement = (lineId: string) => {
    const tableNum = activeTableRef.current;
    const target = tablesRef.current[tableNum]?.lines.find(
      (l) => l.lineId === lineId && l.itemStatus !== 'removed'
    );
    if (!target) return;

    const tableSent = Boolean(activeTicketByTableRef.current.get(tableNum));
    const computeDecrement = (prev: TableOrderState): TableOrderState => {
      const current = prev.lines.find((l) => l.lineId === lineId && l.itemStatus !== 'removed');
      if (!current) return prev;

      if (current.quantity <= 1) {
        if (tableSent) {
          return {
            ...prev,
            hasUnsentEdits: true,
            lines: prev.lines.map((l) =>
              l.lineId === lineId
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
          lines: prev.lines.filter((l) => l.lineId !== lineId),
        };
      }

      const nextQty = current.quantity - 1;
      return {
        ...prev,
        hasUnsentEdits: tableSent ? true : prev.hasUnsentEdits,
        lines: prev.lines.map((l) =>
          l.lineId === lineId
            ? markLineChanged({ ...l, quantity: nextQty }, tableSent, `Qty ${nextQty}`)
            : l
        ),
      };
    };

    if (target.quantity <= 1) {
      guardStartedItem(target, 'Remove item', computeDecrement);
    } else {
      guardStartedItem(target, `Reduce quantity to ${target.quantity - 1}`, computeDecrement);
    }
  };

  const handleRemoveLine = (line: WaiterOrderLine) => {
    const tableSent = Boolean(activeTicketByTableRef.current.get(activeTableRef.current));
    guardStartedItem(line, 'Remove item', (prev) => {
      if (tableSent) {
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
    const tableSent = Boolean(activeTicketByTableRef.current.get(activeTableRef.current));
    guardStartedItem(line, `Remove "${modifier}"`, (prev) => ({
      ...prev,
      hasUnsentEdits: tableSent ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === line.lineId
          ? markLineChanged(
              { ...l, modifiers: l.modifiers.filter((m) => m !== modifier) },
              tableSent,
              `Removed ${modifier}`
            )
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

    const tableSent = Boolean(activeTicketByTableRef.current.get(activeTableRef.current));
    guardStartedItem(target, `Add "${modifier}"`, (prev) => ({
      ...prev,
      hasUnsentEdits: tableSent ? true : prev.hasUnsentEdits,
      lines: prev.lines.map((l) =>
        l.lineId === lineId
          ? markLineChanged(
              { ...l, modifiers: [...l.modifiers, modifier] },
              tableSent,
              `+ ${modifier}`
            )
          : l
      ),
    }));
  };

  const handleSelectQuestionOption = async (option: string) => {
    const tableNum = activeTableRef.current;
    const session = clarificationSessionsRef.current[tableNum];
    const currentQ = (tablesRef.current[tableNum] ?? currentTable).question;

    if (!session || !currentQ) {
      delete clarificationSessionsRef.current[tableNum];
      const matched = menu.find(
        (m) => m.name.toLowerCase() === option.toLowerCase() && m.available
      );
      const tableSent = Boolean(activeTicketByTableRef.current.get(tableNum));
      updateTableByNumber(tableNum, (prev) => {
        const nextLines = [...prev.lines];
        if (matched) {
          nextLines.push({
            lineId: makeLineId(),
            menuItemId: matched.id,
            quantity: 1,
            modifiers: [],
            itemStatus: 'new',
            changeMarker: tableSent ? 'new' : 'none',
            changeNote: tableSent ? 'New item' : undefined,
          });
        }
        return {
          ...prev,
          question: null,
          lines: nextLines,
          hasUnsentEdits: tableSent && Boolean(matched) ? true : prev.hasUnsentEdits,
        };
      });
      setMicState('idle');
      return;
    }

    if (isParsingRef.current) return;
    isParsingRef.current = true;
    setMicState('thinking');
    setActionError(null);

    const targetTableNum = session.tableNumber;
    const liveServerTicket = activeTicketByTableRef.current.get(targetTableNum) ?? null;
    const syncedBaseLines = mergeServerItemStatuses(session.baseLines, liveServerTicket);
    const nextAnswers = [...session.answers, { question: currentQ.question, answer: option }];
    const clarificationNote = nextAnswers
      .map((a) => `${a.question} -> ${a.answer}`)
      .join('; ');
    const reprocessedTranscript = `${session.originalTranscript} [Clarification: ${clarificationNote}]`;

    try {
      const result = await parseTranscript({
        transcript: reprocessedTranscript,
        table_number: targetTableNum,
        current_draft_or_ticket: syncedBaseLines.map((l) => ({
          line_id: l.lineId,
          menu_item_id: l.menuItemId,
          quantity: l.quantity,
          modifiers: l.modifiers,
          item_status: l.itemStatus,
        })),
      });
      if (!mountedRef.current) return;

      const hasAnotherQuestion = result.operations.some((op) => op.op === 'ask_question');
      if (hasAnotherQuestion) {
        clarificationSessionsRef.current[targetTableNum] = {
          ...session,
          baseLines: syncedBaseLines,
          answers: nextAnswers,
        };
      } else {
        delete clarificationSessionsRef.current[targetTableNum];
      }

      const elapsedSec = Math.max(0.1, Number((result.processed_ms / 1000).toFixed(1)));
      applyParseResult(
        session.originalTranscript,
        result,
        elapsedSec,
        syncedBaseLines,
        targetTableNum
      );
    } catch (err) {
      if (!mountedRef.current) return;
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
      let nextLines = [...prev.lines];
      if (altItem) {
        const existing = nextLines.find(
          (l) =>
            l.menuItemId === altItem.id &&
            (l.itemStatus === 'new' || l.itemStatus === 'acknowledged') &&
            l.modifiers.length === 0
        );
        if (existing) {
          nextLines = nextLines.map((l) =>
            l.lineId === existing.lineId
              ? markLineChanged(
                  { ...l, quantity: l.quantity + 1 },
                  isSentTicket,
                  `Qty ${l.quantity + 1}`
                )
              : l
          );
        } else {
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
              ? markLineChanged(
                  { ...l, quantity: l.quantity + 1 },
                  isSentTicket,
                  `Qty ${l.quantity + 1}`
                )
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
    handleDecrement(editableLine.lineId);
  };

  const handleSendToKitchen = async () => {
    if (isOffline) {
      setActionError("You're offline, so nothing was sent. Reconnect, then send again.");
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
      notifySendSuccess(created.id, `Table ${created.table_number} sent to the kitchen`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The order didn't reach the kitchen. Check the connection and send again.");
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
      removeTicketLocally(activeServerTicket.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The table wasn't cleared. Try again.");
    }
  };

  const handleDemoStateTrigger = (trigger: DemoStateTrigger) => {
    setActionError(null);
    setAlreadyStartedPrompt(null);
    delete clarificationSessionsRef.current[activeTable];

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
  const visibleOrderLines = currentTable.lines.filter((l) => menuById.has(l.menuItemId));
  const hasUnavailableDraftLines = activeLines.some(
    (l) =>
      l.itemStatus === 'new' &&
      (l.changeMarker === 'none' || l.changeMarker === 'new') &&
      menuById.get(l.menuItemId)?.available === false
  );
  const orderTotal = activeLines.reduce((sum, l) => {
    const item = menuById.get(l.menuItemId);
    return sum + (item ? item.price * l.quantity : 0);
  }, 0);
  const canSend =
    (activeLines.length > 0 ||
      (isSentTicket && currentTable.hasUnsentEdits && currentTable.lines.length > 0)) &&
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

  const tableStatus = (() => {
    if (currentTable.ticketStatus === 'ready') {
      return { text: 'Ready to serve', dot: 'bg-leaf', textClass: 'text-leaf-deep' };
    }
    if (isSentTicket) {
      return {
        text: `With the kitchen (rev ${currentTable.revision})`,
        dot: 'bg-turmeric',
        textClass: 'text-ink-2',
      };
    }
    if (activeLines.length > 0) {
      return { text: 'Draft, not sent yet', dot: 'bg-ink-3', textClass: 'text-ink-2' };
    }
    return { text: 'Free', dot: 'bg-steel-3', textClass: 'text-ink-3' };
  })();

  const availableDishCount = menu.filter((m) => m.available).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.page}
      className="steel-canvas relative isolate min-h-screen overflow-x-clip sm:py-6"
    >
      <AmbientAura tone="light" />
      <VoiceBackdrop
        mode={micState === 'listening' ? 'listening' : micState === 'thinking' ? 'thinking' : 'idle'}
        subscribeLevel={subscribeBackdropLevel}
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[440px] flex-col bg-steel/65 sm:bg-steel/90 sm:backdrop-blur-md sm:min-h-[calc(100vh-3rem)] sm:overflow-hidden sm:rounded-[36px] sm:shadow-lift sm:ring-1 sm:ring-steel-3">
        <TopBar
          tables={tables}
          activeTable={activeTable}
          onSelectTable={(num) => {
            if (micStateRef.current === 'listening') {
              const provider = getActiveSpeechProvider();
              if (provider?.cancelListening) {
                provider.cancelListening();
              } else {
                provider?.stopListening();
              }
            }
            micPromptPendingRef.current = false;
            setModifierPickerLineId(null);
            setRevealedAlternatives({});
            setActionError(null);
            setErrorDiagnostic(null);
            setCanFallbackToBrowser(false);
            setPendingTranscript(null);
            setPendingProvider(null);
            setActiveTable(num);
            setAlreadyStartedPrompt(null);
            setMicState(tables[num].question ? 'asking' : 'idle');
          }}
          connectionStatus={connectionStatus}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
          onOpenDemoLab={() => setShowDemoDrawer(true)}
        />

        <main className="flex-1 space-y-4 px-5 pt-1 pb-6">
          {/* Table heading */}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={currentTable.tableNumber}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={SD_MOTION.card}
                  className="font-wide text-[2.1rem] leading-none font-bold tracking-tight text-ink"
                >
                  <TypewriterText
                    text={`Table ${currentTable.tableNumber}`}
                    speedMs={35}
                    cursorClassName="bg-turmeric"
                  />
                </motion.h1>
              </AnimatePresence>
              <p className={`mt-1.5 flex items-center gap-2 ${tableStatus.textClass}`}>
                <span className={`h-2 w-2 rounded-full ${tableStatus.dot}`} aria-hidden="true" />
                {tableStatus.text}
              </p>
            </div>
            {(currentTable.ticketStatus === 'ready' ||
              (isSentTicket && activeLines.length === 0 && !currentTable.hasUnsentEdits)) && (
              <Button surface="light" variant="success" size="sm" onClick={() => void handleClearTable()}>
                Clear table
              </Button>
            )}
          </div>

          {/* Order / Menu switch */}
          <div
            role="tablist"
            aria-label="Waiter workspace mode"
            className="glass-track grid grid-cols-2 rounded-2xl p-1"
          >
            {(
              [
                { id: 'order', label: 'Order', count: activeLines.length },
                { id: 'menu', label: 'Menu', count: availableDishCount },
              ] as const
            ).map((tab) => {
              const selected = activeWaiterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveWaiterTab(tab.id)}
                  className={`relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl font-semibold transition-colors ${
                    selected ? 'text-ink' : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="sd-waiter-tab"
                      transition={SD_MOTION.spring}
                      className="glass-pill absolute inset-0 rounded-xl"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative">{tab.label}</span>
                  <span className="relative tnum text-ink-3">{tab.count}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence>
            {justSentNotice && (
              <Notification
                key={justSentNotice.id}
                surface="light"
                tone="leaf"
                title={justSentNotice.text}
                onDismiss={() => setJustSentNotice(null)}
              />
            )}
          </AnimatePresence>

                    <AlertBanners
            isOffline={isOffline}
            onReconnect={() => void reload()}
            errorMessage={combinedError}
            errorTitle={syncError ? "Can't reach the order server" : "Couldn't process that"}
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
            onKeepSpecialNote={(report) =>
              applyUnsupportedModifierChoice(
                report,
                `Special note: ${report.modifier}`,
                report.quantity === 1
              )
            }
            onUseValidModifier={(report, validMod) =>
              applyUnsupportedModifierChoice(report, validMod, report.quantity === 1)
            }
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

          {/* Order pad or menu */}
          <AnimatePresence mode="wait" initial={false}>
            {loading ? (
              <motion.div
                key="loading"
                aria-label="Loading orders"
                exit={{ opacity: 0 }}
                className="space-y-px overflow-hidden rounded-[24px] bg-paper ring-1 ring-steel-3"
              >
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="flex items-center gap-3 px-5 py-4">
                    <div className="flex-1 space-y-2">
                      <SkeletonBlock className="h-5 w-40" />
                      <SkeletonBlock className="h-4 w-16" />
                    </div>
                    <SkeletonBlock className="h-11 w-28 rounded-full" />
                  </div>
                ))}
              </motion.div>
            ) : activeWaiterTab === 'menu' ? (
              <motion.div
                key="menu"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={SD_MOTION.card}
              >
                <WaiterMenuBrowser
                  menu={menu}
                  orderLines={currentTable.lines}
                  onAddDish={handleQuickAddDish}
                  onDecrementDish={handleQuickDecrementDish}
                />
              </motion.div>
            ) : visibleOrderLines.length === 0 ? (
              <motion.div
                key={`empty-${currentTable.tableNumber}`}
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={SD_MOTION.card}
                className="glass-paper relative overflow-hidden rounded-[24px] border-2 border-dashed border-steel-3 px-6 py-8"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="rounded-full bg-turmeric-tint px-3 py-1 text-xs font-bold text-[#6B4C00]">
                    VOICE READY
                  </span>
                  <AcousticMotionGraphic />
                </div>
                <p className="font-wide text-[1.4rem] leading-tight font-bold text-ink">
                  <TypewriterText
                    text={`Nothing on table ${currentTable.tableNumber} yet`}
                    speedMs={24}
                    cursorClassName="bg-turmeric"
                  />
                </p>
                <p className="mt-2 text-[1.05rem] leading-relaxed text-ink-2">
                  Tap the mic and say the order the way the guest said it, in any mix of
                  languages.
                </p>
                <p className="mt-3 rounded-xl border-l-2 border-turmeric bg-steel/60 py-2 pr-3 pl-3 text-[1.02rem] text-ink">
                  &ldquo;<TypewriterText text="Ondu masala dose, no onion, eradu idli" delayMs={350} speedMs={24} />&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setActiveWaiterTab('menu')}
                  className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-paper px-4 font-semibold text-ink ring-1 ring-inset ring-steel-3 transition-colors hover:bg-turmeric hover:ring-turmeric"
                >
                  <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                  Pick from the menu instead
                </button>
              </motion.div>
            ) : (
              <motion.ul
                key={`order-${currentTable.tableNumber}`}
                aria-label="Current order lines"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={SD_MOTION.card}
                className="divide-y divide-steel-2 overflow-hidden rounded-[24px] bg-paper ring-1 ring-steel-3"
              >
                <AnimatePresence initial={false}>
                  {visibleOrderLines.map((line) => {
                    const item = menuById.get(line.menuItemId)!;
                    return (
                      <OrderLineCard
                        key={line.lineId}
                        line={line}
                        menuItem={item}
                        onIncrement={() => handleIncrement(line.lineId)}
                        onDecrement={() => handleDecrement(line.lineId)}
                        onRemoveLine={() => handleRemoveLine(line)}
                        onRemoveModifier={(mod) => handleRemoveModifier(line, mod)}
                        onOpenModifierPicker={() => setModifierPickerLineId(line.lineId)}
                      />
                    );
                  })}
                </AnimatePresence>
              </motion.ul>
            )}
          </AnimatePresence>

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
            processedSeconds={currentTable.processedSeconds}
          />

          <AnimatePresence>
            {currentTable.question && (
              <QuestionCard
                key={currentTable.question.question}
                questionState={currentTable.question}
                onSelectOption={(opt) => void handleSelectQuestionOption(opt)}
                onEditTranscript={() => {
                  const tableNum = activeTableRef.current;
                  const textToEdit =
                    clarificationSessionsRef.current[tableNum]?.originalTranscript ||
                    currentTable.rawTranscript;
                  delete clarificationSessionsRef.current[tableNum];
                  setPendingTranscript(textToEdit);
                  setPendingProvider(null);
                  updateCurrentTable((prev) => ({ ...prev, question: null }));
                  setMicState('idle');
                }}
                onDismiss={() => {
                  delete clarificationSessionsRef.current[activeTableRef.current];
                  updateCurrentTable((prev) => ({ ...prev, question: null }));
                  setMicState('idle');
                }}
              />
            )}
          </AnimatePresence>
        </main>

        <MicAndActionDock
          micState={micState}
          sttProvider={sttProvider}
          recordingSeconds={recordingSeconds}
          subscribeAudioLevels={subscribeAudioLevels}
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
          sendPulse={sendPulse}
        />

        <AnimatePresence>
          {pickerLine && pickerMenuItem && (
            <ModifierPickerSheet
              key="modifier-sheet"
              menuItem={pickerMenuItem}
              activeModifiers={pickerLine.modifiers}
              onToggleModifier={(mod) => handleToggleModifier(pickerLine.lineId, mod)}
              onClose={() => setModifierPickerLineId(null)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showDemoDrawer && (
            <DemoStateDrawer
              key="demo-sheet"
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
