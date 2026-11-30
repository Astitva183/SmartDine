import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Volume2,
  VolumeX,
  RotateCcw,
  UtensilsCrossed,
  MessageSquare,
  SlidersHorizontal,
  Plus,
  Minus,
  Info,
  X,
  CheckCircle2,
  Sparkles,
  Pause,
  Play,
  Send,
} from 'lucide-react';
import {
  fetchBootstrap,
  updateSessionLanguage,
  updateSessionDietary,
  resetTableSession,
  sendAssistantTurn,
  transcribeVoiceAudio,
  addCartItem,
  updateCartItemQty,
  removeCartItem,
  requestOrderConfirmPreview,
  placeConfirmedOrder,
  callWaiterForTable,
  subscribeSseEvents,
} from '../utils/api.js';
import {
  LANGUAGE_PICKER_OPTIONS,
  getLanguageMeta,
  getWelcomeMessage,
  formatDishNames,
  formatEngineLabel,
} from '../utils/localize.js';
import {
  markUserInteraction,
  isCloudSttEnabled,
  isCloudTtsEnabled,
  supportsMediaRecorder,
  supportsWebSpeechRecognition,
  startAudioCaptureSession,
  startWebSpeechRecognition,
  speakAssistantText,
  stopSpeaking,
  pauseSpeaking,
  resumeSpeaking,
} from '../utils/voice.js';
import { navigateTo } from '../utils/router.js';
import { VegMarker, SpiceMeter } from '../components/DietBadges.jsx';
import DishImage from '../components/DishImage.jsx';
import DishDetailsModal from '../components/DishDetailsModal.jsx';
import DietaryModal from '../components/DietaryModal.jsx';
import MicHero from '../components/MicHero.jsx';
import ApiKeySettings from '../components/ApiKeySettings.jsx';
import CartBarAndDrawer, {
  ConfirmOrderModal,
  OrderStatusTracker,
} from '../components/CartDrawer.jsx';
import VisualMenuView from './VisualMenuView.jsx';

const WAITER_REASONS = [
  'Need water / cutlery',
  'Need help with my order',
  'Request bill / check',
  'Assistance at table',
];

function hydrateTranscript(history = [], language = 'en', tableId = '1', menu = []) {
  const menuMap = new Map((menu || []).map((d) => [d.id, d]));

  if (Array.isArray(history) && history.length > 0) {
    return history.map((entry, idx) => {
      const metaDishIds = entry.meta?.recommendedDishIds || [];
      const fromMeta = metaDishIds.map((id) => menuMap.get(id)).filter(Boolean);
      const recommendedDishes =
        entry.meta?.recommendedDishes ||
        entry.recommendedDishes ||
        fromMeta;

      return {
        id: entry.id || `hist-${idx}`,
        role: entry.role || 'assistant',
        text: entry.text || '',
        language: entry.language || language || 'en',
        engine: entry.meta?.engine || entry.engine || '',
        voiceMode: entry.meta?.voiceMode || '',
        recommendedDishes,
        timestamp: entry.timestamp,
      };
    });
  }

  return [
    {
      id: 'welcome-greeting',
      role: 'assistant',
      text: getWelcomeMessage(language, tableId),
      language: language || 'en',
      engine: 'Welcome',
      isWelcome: true,
      recommendedDishes: [],
      timestamp: new Date().toISOString(),
    },
  ];
}

export default function CustomerScreen({ tableId = '1', activeTab = 'assistant' }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [menu, setMenu] = useState([]);
  const [activeLang, setActiveLang] = useState('en');
  const [suggestionLanguage, setSuggestionLanguage] = useState(null);
  const [chatDraft, setChatDraft] = useState('');
  const [voiceDraft, setVoiceDraft] = useState(null);
  const [dietaryPrefs, setDietaryPrefs] = useState({
    vegetarian: false,
    vegan: false,
    jain: false,
    noOnionGarlic: false,
    allergies: [],
  });
  const [cart, setCart] = useState({ items: [], itemCount: 0, subtotal: 0, total: 0 });
  const [orders, setOrders] = useState([]);
  const [capabilities, setCapabilities] = useState({});
  const [messages, setMessages] = useState([]);

  const [muted, setMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [micState, setMicState] = useState('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');
  const [playingMessageId, setPlayingMessageId] = useState(null);
  const [speechPaused, setSpeechPaused] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmSnapshot, setConfirmSnapshot] = useState(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [busyDishId, setBusyDishId] = useState(null);

  const [selectedDish, setSelectedDish] = useState(null);
  const [similarTargetDish, setSimilarTargetDish] = useState(null);
  const [dietaryModalOpen, setDietaryModalOpen] = useState(false);
  const [waiterSheetOpen, setWaiterSheetOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const mediaCaptureRef = useRef(null);
  const speechRecRef = useRef(null);
  const messagesEndRef = useRef(null);
  const mutedRef = useRef(muted);
  const capabilitiesRef = useRef(capabilities);
  const welcomeSpokenTableRef = useRef(null);
  const dismissedConfirmAtRef = useRef(null);
  const playbackIdRef = useRef(0);

  mutedRef.current = muted;
  capabilitiesRef.current = capabilities;

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const speakMessage = useCallback(
    async (text, lang, { messageId = null, isAutoWelcome = false } = {}) => {
      if (mutedRef.current || !text) return;
      const playbackId = ++playbackIdRef.current;
      setPlayingMessageId(null);
      setSpeechPaused(false);
      const result = await speakAssistantText({
        text,
        language: lang,
        capabilities: capabilitiesRef.current,
        isAutoWelcome,
        onStart: (mode) => {
          if (playbackId !== playbackIdRef.current) return;
          setPlayingMessageId(messageId);
          setMicState((prev) => (prev === 'listening' || prev === 'processing' ? prev : 'speaking'));
          setAutoplayBlocked(false);
          if (messageId) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, voiceMode: mode } : m))
            );
          }
        },
        onEnd: () => {
          if (playbackId !== playbackIdRef.current) return;
          setPlayingMessageId(null);
          setSpeechPaused(false);
          setMicState((prev) => (prev === 'speaking' ? 'idle' : prev));
        },
      });

      if (isAutoWelcome && result?.blocked) {
        setAutoplayBlocked(true);
      }
      if (result?.missingVoice) {
        setVoiceNotice(`Browser voice for ${getLanguageMeta(lang).nativeName} is unavailable. Check your cloud voice connection or install a matching device voice.`);
      }
    },
    []
  );

  useEffect(() => {
    if (micState !== 'speaking') {
      setPlayingMessageId(null);
      setSpeechPaused(false);
    }
  }, [micState]);

  const loadTableData = useCallback(
    async ({ speakWelcomeIfFresh = false } = {}) => {
      try {
        setLoadError('');
        const data = await fetchBootstrap(tableId);
        const nextMenu = data.menu || [];
        const nextSession = data.session || {};
        const nextLang = nextSession.language || 'en';
        const nextCart = data.cart || {
          items: [],
          itemCount: 0,
          subtotal: 0,
          total: 0,
        };
        const nextOrders = data.orders || [];
        const nextCaps = data.capabilities || {};

        setMenu(nextMenu);
        setActiveLang(nextLang);
        setDietaryPrefs(
          nextSession.dietaryPrefs || {
            vegetarian: false,
            vegan: false,
            jain: false,
            noOnionGarlic: false,
            allergies: [],
          }
        );
        setCart(nextCart);
        setOrders(nextOrders);
        setCapabilities(nextCaps);
        capabilitiesRef.current = nextCaps;

        const hydrated = hydrateTranscript(nextSession.history, nextLang, tableId, nextMenu);
        setMessages(hydrated);

        if (
          nextSession.awaitingOrderConfirmation &&
          nextSession.confirmationSnapshot &&
          dismissedConfirmAtRef.current !== nextSession.confirmationSnapshot.preparedAt
        ) {
          setConfirmSnapshot(nextSession.confirmationSnapshot);
        }

        if (
          speakWelcomeIfFresh &&
          welcomeSpokenTableRef.current !== tableId &&
          (!nextSession.history || nextSession.history.length === 0)
        ) {
          welcomeSpokenTableRef.current = tableId;
          const welcomeMsg = hydrated[0];
          if (welcomeMsg && !mutedRef.current) {
            speakMessage(welcomeMsg.text, welcomeMsg.language, {
              messageId: welcomeMsg.id,
              isAutoWelcome: true,
            });
          }
        }
      } catch (err) {
        setLoadError(err.message || 'Unable to connect to restaurant server.');
      } finally {
        setLoading(false);
      }
    },
    [tableId, speakMessage]
  );

  useEffect(() => {
    setLoading(true);
    setDrawerOpen(false);
    setConfirmSnapshot(null);
    setAutoplayBlocked(false);
    stopSpeaking();
    loadTableData({ speakWelcomeIfFresh: true });
    return () => {
      stopSpeaking();
      mediaCaptureRef.current?.cancel?.();
      speechRecRef.current?.abort?.();
    };
  }, [tableId, loadTableData]);

  // Live SSE updates for menu availability, cart changes, and order status
  useEffect(() => {
    let fallbackInterval = null;

    const startPollingFallback = () => {
      if (fallbackInterval) return;
      fallbackInterval = setInterval(async () => {
        try {
          const data = await fetchBootstrap(tableId);
          if (data.menu) setMenu(data.menu);
          if (data.cart) setCart(data.cart);
          if (data.orders) setOrders(data.orders);
        } catch {
          // ignore transient poll error
        }
      }, 6000);
    };

    const stopPollingFallback = () => {
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
    };

    const unsub = subscribeSseEvents({
      onOpen: () => {
        stopPollingFallback();
      },
      onError: () => {
        startPollingFallback();
      },
      onMenuUpdated: (payload) => {
        const updatedDish = payload?.dish;
        const dishId = payload?.dishId || updatedDish?.id;
        if (!dishId) return;
        setMenu((prev) =>
          prev.map((d) =>
            d.id === dishId
              ? updatedDish || { ...d, available: Boolean(payload.available) }
              : d
          )
        );
      },
      onCartUpdated: (payload) => {
        if (String(payload?.tableId) === String(tableId) && payload?.cart) {
          setCart(payload.cart);
        }
      },
      onOrderCreated: (payload) => {
        const order = payload?.order;
        if (!order || String(order.tableId) !== String(tableId)) return;
        setOrders((prev) => {
          if (prev.some((o) => o.id === order.id)) return prev;
          return [order, ...prev];
        });
      },
      onOrderUpdated: (payload) => {
        const order = payload?.order;
        if (!order || String(order.tableId) !== String(tableId)) return;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === order.id);
          if (!exists) return [order, ...prev];
          return prev.map((o) => (o.id === order.id ? order : o));
        });
      },
    });

    return () => {
      unsub();
      stopPollingFallback();
    };
  }, [tableId]);

  useEffect(() => {
    if (activeTab === 'assistant') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, activeTab]);

  const menuById = useMemo(() => {
    const map = new Map();
    for (const d of menu) map.set(d.id, d);
    return map;
  }, [menu]);

  const cartQtyMap = useMemo(() => {
    const map = new Map();
    for (const item of cart?.items || []) {
      map.set(item.dishId, (map.get(item.dishId) || 0) + item.quantity);
    }
    return map;
  }, [cart]);

  const handleLanguageChange = async (langCode) => {
    markUserInteraction();
    playbackIdRef.current += 1;
    stopSpeaking();
    setPlayingMessageId(null);
    setSpeechPaused(false);
    setMicState((prev) => (prev === 'speaking' ? 'idle' : prev));
    setActiveLang(langCode);
    setMessages((prev) =>
      prev.map((m) =>
        m.isWelcome
          ? {
              ...m,
              language: langCode,
              text: getWelcomeMessage(langCode, tableId),
            }
          : m
      )
    );
    try {
      await updateSessionLanguage(tableId, langCode);
    } catch {
      // ignore if transient
    }
  };

  const handleToggleMute = () => {
    markUserInteraction();
    setAutoplayBlocked(false);
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        stopSpeaking();
        setMicState((m) => (m === 'speaking' ? 'idle' : m));
      }
      return next;
    });
  };

  const handleSaveDietary = async (nextPrefs) => {
    markUserInteraction();
    const res = await updateSessionDietary(tableId, nextPrefs);
    setDietaryPrefs(res?.session?.dietaryPrefs || res?.dietaryPrefs || nextPrefs);
    showToast('Dietary preferences updated.', 'success');
  };

  const handleRemoveDietaryChip = async (patch) => {
    const nextPrefs = { ...dietaryPrefs, ...patch };
    await handleSaveDietary(nextPrefs);
  };

  const handleResetSession = async () => {
    markUserInteraction();
    stopSpeaking();
    setMicState('idle');
    setConfirmSnapshot(null);
    setDrawerOpen(false);
    try {
      const res = await resetTableSession(tableId);
      const nextLang = res?.session?.language || 'en';
      setActiveLang(nextLang);
      setDietaryPrefs(
        res?.session?.dietaryPrefs || {
          vegetarian: false,
          vegan: false,
          jain: false,
          noOnionGarlic: false,
          allergies: [],
        }
      );
      setCart(res?.cart || { items: [], itemCount: 0, subtotal: 0, total: 0 });
      const freshWelcome = hydrateTranscript([], nextLang, tableId, menu);
      setMessages(freshWelcome);
      showToast(`Table ${tableId} assistant session reset.`, 'info');
      if (!mutedRef.current) {
        speakMessage(freshWelcome[0].text, nextLang, { messageId: freshWelcome[0].id });
      }
    } catch (err) {
      showToast(err.message || 'Could not reset session.', 'error');
    }
  };

  const handleSendMessage = useCallback(
    async (rawText, languageHint) => {
      const text = String(rawText || '').trim();
      if (!text) return;

      markUserInteraction();
      setAutoplayBlocked(false);
      setVoiceNotice('');
      setInterimTranscript('');

      const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const msgLang = languageHint || activeLang;

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: 'user',
          text,
          language: msgLang,
          timestamp: new Date().toISOString(),
        },
      ]);

      setMicState('processing');

      try {
        const res = await sendAssistantTurn({
          tableId,
          text,
          language: msgLang,
        });

        const replyLang = res.language || res.session?.language || msgLang;
        if (replyLang && replyLang !== activeLang) {
          setActiveLang(replyLang);
        }

        if (res.session?.dietaryPrefs) {
          setDietaryPrefs(res.session.dietaryPrefs);
        }
        if (res.cart) {
          setCart(res.cart);
        }

        // Update user message badge if backend detected a different language
        if (res.language) {
          setMessages((prev) =>
            prev.map((m) => (m.id === userMsgId ? { ...m, language: res.language } : m))
          );
        }

        const recommendedRaw =
          res.recommendedDishes || res.dishes || res.alternatives || [];
        const recommendedDishes = recommendedRaw.map((d) =>
          d?.id && menuById.has(d.id) ? { ...menuById.get(d.id), ...d } : d
        );

        const assistantMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const replyText = res.reply || 'Here is what I found on our menu.';

        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            text: replyText,
            language: replyLang,
            engine: res.engine || 'assistant',
            recommendedDishes,
            timestamp: new Date().toISOString(),
          },
        ]);

        const snapshot =
          res.confirmationSnapshot ||
          res.session?.confirmationSnapshot ||
          res.cart?.confirmationSnapshot;
        if (
          (res.awaitingConfirmation || res.session?.awaitingOrderConfirmation) &&
          snapshot
        ) {
          setConfirmSnapshot(snapshot);
          setConfirmError('');
        }

        if (res.orderPlaced) {
          setConfirmSnapshot(null);
          setDrawerOpen(false);
          setOrders((prev) => {
            if (prev.some((o) => o.id === res.orderPlaced.id)) return prev;
            return [res.orderPlaced, ...prev];
          });
          showToast(`Order ${res.orderPlaced.id} sent to kitchen!`, 'success');
        }

        if (res.waiterCalled) {
          showToast(`Waiter notified for Table ${tableId}.`, 'success');
        }

        setMicState('idle');

        if (!mutedRef.current) {
          speakMessage(replyText, replyLang, { messageId: assistantMsgId });
        }
      } catch (err) {
        setMicState('idle');
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text:
              err.message ||
              'Sorry, I had trouble reaching the kitchen assistant. Please try again or use the Visual Menu.',
            language: activeLang,
            engine: 'offline',
            recommendedDishes: [],
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    },
    [tableId, activeLang, menuById, speakMessage, showToast]
  );

  const runWebSpeechCapture = useCallback(async () => {
    if (!supportsWebSpeechRecognition()) {
      setMicState('idle');
      setVoiceNotice(
        'Voice capture is not supported in this browser. Type below or tap a quick phrase.'
      );
      return;
    }

    try {
      setMicState('listening');
      setInterimTranscript('');
      setVoiceNotice('');
      const rec = startWebSpeechRecognition({
        language: activeLang,
        onInterim: (interim) => setInterimTranscript(interim),
      });
      speechRecRef.current = rec;
      const { transcript } = await rec.promise;
      speechRecRef.current = null;
      setInterimTranscript('');

      if (transcript) {
        setVoiceDraft({ text: transcript, language: activeLang });
        setMicState('idle');
      } else {
        setMicState('idle');
        setVoiceNotice('Did not hear speech — tap mic to try again or type below.');
      }
    } catch (err) {
      speechRecRef.current = null;
      setInterimTranscript('');
      setMicState('idle');
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('not-allowed') || msg.includes('denied')) {
        setVoiceNotice('Microphone permission denied. Type below or tap a quick phrase.');
      } else if (msg.includes('no-speech')) {
        setVoiceNotice('No speech detected. Tap mic again or type below.');
      } else {
        setVoiceNotice('Speech recognition unavailable — please type below or tap a phrase.');
      }
    }
  }, [activeLang]);

  const handleMicClick = async () => {
    markUserInteraction();
    setAutoplayBlocked(false);

    if (micState === 'speaking') {
      stopSpeaking();
      setMicState('idle');
      return;
    }

    if (micState === 'listening') {
      if (speechRecRef.current) {
        speechRecRef.current.stop();
        return;
      }
      if (mediaCaptureRef.current) {
        const capture = mediaCaptureRef.current;
        mediaCaptureRef.current = null;
        setMicState('processing');
        try {
          const { audioBase64, mimeType } = await capture.stop();
          if (!audioBase64) {
            setMicState('idle');
            return;
          }
          const stt = await transcribeVoiceAudio({
            audioBase64,
            mimeType,
            languageHint: activeLang,
          });
          const transcript = (stt?.transcript || stt?.text || '').trim();
          if (stt?.ok && transcript) {
            setVoiceDraft({ text: transcript, language: stt.language || activeLang });
            setMicState('idle');
            return;
          }
          if (stt?.fallback === 'web_speech' && supportsWebSpeechRecognition()) {
            setVoiceNotice('Switching to browser voice recognition — please speak now.');
            await runWebSpeechCapture();
            return;
          }
          setMicState('idle');
          setVoiceNotice(
            stt?.reason || 'Could not transcribe audio. Try typing below or tap a phrase.'
          );
        } catch {
          setMicState('idle');
          setVoiceNotice('Audio capture failed — please use Type instead below.');
        }
      }
      return;
    }

    if (micState !== 'idle') return;

    setVoiceDraft(null);

    const useCloudStt =
      isCloudSttEnabled(capabilities) && supportsMediaRecorder();

    if (useCloudStt) {
      try {
        setVoiceNotice('');
        const capture = await startAudioCaptureSession();
        mediaCaptureRef.current = capture;
        setMicState('listening');
        return;
      } catch {
        mediaCaptureRef.current = null;
        // Fall through to Web SpeechRecognition if getUserMedia / MediaRecorder fails
      }
    }

    await runWebSpeechCapture();
  };

  const handleAddDish = async (dishId) => {
    markUserInteraction();
    setBusyDishId(dishId);
    try {
      const res = await addCartItem(tableId, { dishIdOrName: dishId, quantity: 1 });
      if (res.cart) setCart(res.cart);
      const dish = menuById.get(dishId);
      showToast(`Added ${dish?.transliteration || 'dish'} to cart.`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not add dish.', 'error');
    } finally {
      setBusyDishId(null);
    }
  };

  const handleUpdateQty = async (dishId, nextQty) => {
    markUserInteraction();
    setBusyDishId(dishId);
    try {
      const res =
        nextQty <= 0
          ? await removeCartItem(tableId, dishId)
          : await updateCartItemQty(tableId, dishId, nextQty);
      if (res.cart) setCart(res.cart);
    } catch (err) {
      showToast(err.message || 'Could not update cart.', 'error');
    } finally {
      setBusyDishId(null);
    }
  };

  const handleRemoveItem = async (dishId) => {
    markUserInteraction();
    setBusyDishId(dishId);
    try {
      const res = await removeCartItem(tableId, dishId);
      if (res.cart) setCart(res.cart);
    } catch (err) {
      showToast(err.message || 'Could not remove item.', 'error');
    } finally {
      setBusyDishId(null);
    }
  };

  const handleReviewOrder = async () => {
    markUserInteraction();
    setReviewLoading(true);
    setConfirmError('');
    try {
      const res = await requestOrderConfirmPreview(tableId);
      if (res.cart) setCart(res.cart);
      setConfirmSnapshot(res.confirmationSnapshot || res.cart?.confirmationSnapshot);
      setDrawerOpen(false);
    } catch (err) {
      showToast(err.message || 'Cannot review order right now.', 'error');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleConfirmPlaceOrder = async () => {
    markUserInteraction();
    setConfirmSubmitting(true);
    setConfirmError('');
    try {
      const res = await placeConfirmedOrder(tableId);
      if (res.cart) setCart(res.cart);
      if (res.order) {
        setOrders((prev) => {
          if (prev.some((o) => o.id === res.order.id)) return prev;
          return [res.order, ...prev];
        });
      }
      setConfirmSnapshot(null);
      setDrawerOpen(false);
      showToast(`Order ${res.order?.id || ''} sent to kitchen!`, 'success');
      if (!mutedRef.current) {
        speakMessage(
          `Order confirmed! Your order ${res.order?.id || ''} has been sent to the kitchen.`,
          activeLang
        );
      }
    } catch (err) {
      setConfirmError(err.message || 'Failed to place order.');
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleCallWaiter = async (reason) => {
    markUserInteraction();
    setWaiterSheetOpen(false);
    try {
      await callWaiterForTable(tableId, reason);
      showToast(`Waiter called to Table ${tableId} (${reason}).`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to notify waiter.', 'error');
    }
  };

  const handleSeeSimilarFromMenu = (dish) => {
    setSimilarTargetDish(dish);
    if (activeTab !== 'menu') {
      navigateTo(`/table/${tableId}/menu`);
    }
  };

  const activeDietaryChips = useMemo(() => {
    const chips = [];
    if (dietaryPrefs?.vegetarian) {
      chips.push({ id: 'vegetarian', label: 'Veg', patch: { vegetarian: false } });
    }
    if (dietaryPrefs?.vegan) {
      chips.push({ id: 'vegan', label: 'Vegan', patch: { vegan: false } });
    }
    if (dietaryPrefs?.jain) {
      chips.push({ id: 'jain', label: 'Jain', patch: { jain: false } });
    }
    if (dietaryPrefs?.noOnionGarlic) {
      chips.push({
        id: 'noOnionGarlic',
        label: 'No Onion/Garlic',
        patch: { noOnionGarlic: false },
      });
    }
    for (const allergy of dietaryPrefs?.allergies || []) {
      chips.push({
        id: `allergy-${allergy}`,
        label: `Allergy: ${allergy}`,
        isAllergy: true,
        patch: {
          allergies: (dietaryPrefs.allergies || []).filter((a) => a !== allergy),
        },
      });
    }
    return chips;
  }, [dietaryPrefs]);

  const sttModeLabel = useMemo(() => {
    const cloudStt = isCloudSttEnabled(capabilities);
    const cloudTts = isCloudTtsEnabled(capabilities);
    if (!capabilities.cloudAi && !capabilities.cloudVoice) {
      return supportsWebSpeechRecognition()
        ? 'Key not set · Built-in NLU & Browser Voice'
        : 'Key not set · Built-in NLU & Text Mode';
    }
    if (cloudStt && cloudTts) return 'Cloud STT & TTS';
    if (cloudStt) return 'Cloud STT · Browser Voice';
    if (supportsWebSpeechRecognition()) return 'Browser Voice Ready';
    return 'Text & Quick Tap Mode';
  }, [capabilities]);

  return (
    <div className="min-h-screen bg-[#FAF5EE] pb-28 text-[#1E1612]">
      {/* Sticky High-Contrast Espresso Header */}
      <header className="sticky top-0 z-30 border-b border-[#D97706]/30 bg-[#1E1612] text-[#FAF5EE] shadow-md">
        <div className="mx-auto max-w-4xl px-3 py-2.5 sm:px-4">
          {/* Top row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                aria-label="Back to table launcher"
                className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#FAF5EE] hover:bg-white/20"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#D97706] px-2.5 py-0.5 text-xs font-extrabold text-[#1E1612]">
                    Table {tableId}
                  </span>
                  <span className="font-display text-base font-bold text-[#FAF5EE] sm:text-lg">
                    Namma Mane Tiffins
                  </span>
                  {!loading && !loadError && (
                    <span className="hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FDE68A] md:inline-flex">
                      {sttModeLabel}
                    </span>
                  )}
                </div>
                <p className="hidden text-[11px] text-[#D7C4B2] sm:block">
                  Your restaurant. Your language. Just speak.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute assistant voice' : 'Mute assistant voice'}
                className={`inline-flex min-h-12 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold transition ${
                  muted
                    ? 'border-[#FCA5A5]/40 bg-[#B91C1C]/25 text-[#FECACA]'
                    : 'border-white/15 bg-white/10 text-[#FAF5EE] hover:bg-white/20'
                }`}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                <span className="hidden sm:inline">{muted ? 'Muted' : 'Audio On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  markUserInteraction();
                  setWaiterSheetOpen((v) => !v);
                }}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl bg-[#C2410C] px-3.5 text-xs font-extrabold text-white shadow hover:bg-[#EA580C]"
              >
                <BellRing className="h-4 w-4" />
                <span>Call Waiter</span>
              </button>

              <button
                type="button"
                onClick={handleResetSession}
                title="Reset conversation & cart"
                aria-label="Reset session"
                className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#D7C4B2] hover:bg-white/20 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Language Picker + Mode Tabs */}
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
              role="group"
              aria-label="Language picker"
            >
              {LANGUAGE_PICKER_OPTIONS.map((lang) => {
                const active = suggestionLanguage === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      if (active) setSuggestionLanguage('all');
                      else { setSuggestionLanguage(lang.code); handleLanguageChange(lang.code); }
                    }}
                    aria-pressed={active}
                    title={active ? 'Show suggestions in all languages' : `Select ${lang.nativeName}`}
                    className={`min-h-12 shrink-0 rounded-xl border px-3 text-xs font-extrabold transition ${
                      active
                        ? 'border-[#FBBF24] bg-[#FBBF24] text-[#1E1612] shadow'
                        : 'border-white/15 bg-[#2A1F1A] text-[#FAF5EE] hover:border-[#D97706]'
                    }`}
                  >
                    {lang.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#140E0B] p-1">
              <button
                type="button"
                onClick={() => navigateTo(`/table/${tableId}`)}
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
                  activeTab === 'assistant'
                    ? 'bg-[#D97706] text-[#1E1612]'
                    : 'text-[#D7C4B2] hover:text-white'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                <span>Voice Assistant</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo(`/table/${tableId}/menu`)}
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
                  activeTab === 'menu'
                    ? 'bg-[#D97706] text-[#1E1612]'
                    : 'text-[#D7C4B2] hover:text-white'
                }`}
              >
                <UtensilsCrossed className="h-4 w-4" />
                <span>Visual Menu</span>
              </button>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-[#D7C4B2]">Voice language: {getLanguageMeta(activeLang).nativeName} · Tap a language again to show all suggestions</p>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="mx-auto mt-3 max-w-4xl px-3 sm:px-4">
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold shadow ${
              toast.tone === 'error'
                ? 'border-[#B91C1C]/40 bg-[#FEE2E2] text-[#991B1B]'
                : toast.tone === 'success'
                  ? 'border-[#15803D]/40 bg-[#DCFCE7] text-[#14532D]'
                  : 'border-[#D97706]/40 bg-[#FEF3C7] text-[#1E1612]'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toast.message}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss alert"
              className="rounded-lg p-1 hover:bg-black/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Call Waiter Quick Reason Bar */}
      {waiterSheetOpen && (
        <div className="mx-auto mt-3 max-w-4xl px-3 sm:px-4">
          <div className="animate-sheet-up rounded-3xl border-2 border-[#C2410C]/45 bg-[#FFFDF9] p-4 shadow-xl">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#1E1612]">
                Call Waiter to Table {tableId}
              </h2>
              <button
                type="button"
                onClick={() => setWaiterSheetOpen(false)}
                aria-label="Close waiter menu"
                className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E9DA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {WAITER_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => handleCallWaiter(reason)}
                  className="min-h-12 rounded-2xl border border-[#1E1612]/15 bg-[#FAF5EE] px-4 text-left text-sm font-bold text-[#1E1612] hover:border-[#C2410C] hover:bg-[#F3E9DA]"
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-4xl space-y-4 px-3 pt-3 sm:px-4">
        {activeTab === 'assistant' && (
          <ApiKeySettings onKeysChanged={async () => {
            const data = await fetchBootstrap(tableId);
            setCapabilities(data.capabilities || {});
            capabilitiesRef.current = data.capabilities || {};
          }} />
        )}
        {/* Dietary Preferences Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1E1612]/10 bg-[#FFFDF9] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#6B574B]">
              Dietary:
            </span>
            {activeDietaryChips.length === 0 ? (
              <span className="text-xs font-medium text-[#6B574B]">
                No restrictions set
              </span>
            ) : (
              activeDietaryChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleRemoveDietaryChip(chip.patch)}
                  title="Tap to remove"
                  className={`inline-flex min-h-12 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold ${
                    chip.isAllergy
                      ? 'bg-[#B91C1C] text-white'
                      : 'bg-[#15803D] text-white'
                  }`}
                >
                  <span>{chip.label}</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => setDietaryModalOpen(true)}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#1E1612]/15 bg-[#FAF5EE] px-3 text-xs font-bold text-[#1E1612] hover:border-[#D97706]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#C2410C]" />
            <span>Set Dietary / Allergies</span>
          </button>
        </div>

        {/* Autoplay blocked banner */}
        {autoplayBlocked && !muted && (
          <button
            type="button"
            onClick={() => {
              markUserInteraction();
              setAutoplayBlocked(false);
              const welcomeMsg = messages.find((m) => m.isWelcome) || messages[0];
              if (welcomeMsg) {
                speakMessage(welcomeMsg.text, welcomeMsg.language, {
                  messageId: welcomeMsg.id,
                });
              }
            }}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border-2 border-[#D97706] bg-[#FEF3C7] px-4 py-2.5 text-left text-sm font-extrabold text-[#1E1612] shadow-sm hover:bg-[#FDE68A]"
          >
            <span className="flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-[#C2410C]" />
              Tap to hear welcome greeting in {getLanguageMeta(activeLang).nativeName}
            </span>
            <span className="rounded-xl bg-[#1E1612] px-3 py-1 text-xs font-bold text-[#FBBF24]">
              Play Voice
            </span>
          </button>
        )}

        {/* Live Order Status Tracker */}
        <OrderStatusTracker orders={orders} activeLang={activeLang} />

        {loading ? (
          <div className="rounded-3xl border border-[#1E1612]/10 bg-white p-8 text-center text-sm font-semibold text-[#6B574B]">
            Loading Table {tableId} menu &amp; assistant…
          </div>
        ) : loadError ? (
          <div className="rounded-3xl border border-[#B91C1C]/30 bg-white p-6 text-center">
            <p className="font-bold text-[#B91C1C]">{loadError}</p>
            <button
              type="button"
              onClick={() => loadTableData()}
              className="mt-3 min-h-12 rounded-2xl bg-[#1E1612] px-5 text-sm font-bold text-[#FBBF24]"
            >
              Retry Connection
            </button>
          </div>
        ) : activeTab === 'menu' ? (
          <VisualMenuView
            menu={menu}
            cart={cart}
            activeLang={activeLang}
            dietaryPrefs={dietaryPrefs}
            busyDishId={busyDishId}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onSelectDishDetails={setSelectedDish}
            similarTargetDish={similarTargetDish}
            onChangeSimilarTarget={setSimilarTargetDish}
          />
        ) : (
          <div className="space-y-4">
            {/* Hero Mic + Quick Phrases + Type Instead */}
            <MicHero
              micState={micState}
              activeLang={activeLang}
              suggestionLanguage={suggestionLanguage}
              interimTranscript={interimTranscript}
              voiceNotice={voiceNotice}
              sttModeLabel={sttModeLabel}
              onMicClick={handleMicClick}
              onSubmitText={handleSendMessage}
            />

            {voiceDraft && (
              <form className="animate-sheet-up rounded-2xl border border-[#D97706]/40 bg-[#FFFDF9] p-4 shadow-sm" onSubmit={(event) => {
                event.preventDefault();
                const text = voiceDraft.text.trim();
                if (!text || micState !== 'idle') return;
                const language = voiceDraft.language;
                setVoiceDraft(null);
                handleSendMessage(text, language);
              }}>
                <label htmlFor="voice-review" className="text-sm font-bold text-[#1E1612]">Is this what you said?</label>
                <p className="mt-1 text-xs text-[#6B574B]">Edit anything the microphone misheard before sending.</p>
                <textarea id="voice-review" rows={2} value={voiceDraft.text} onChange={(event) => setVoiceDraft({ ...voiceDraft, text: event.target.value })} className="mt-2 w-full rounded-xl border border-[#1E1612]/25 bg-white p-3 text-base text-[#1E1612]" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="submit" disabled={!voiceDraft.text.trim() || micState !== 'idle'} className="min-h-12 rounded-xl bg-[#C2410C] px-4 text-sm font-bold text-white disabled:opacity-50">Send message</button>
                  <button type="button" onClick={() => setVoiceDraft(null)} className="min-h-12 rounded-xl border border-[#1E1612]/20 px-4 text-sm font-bold">Discard</button>
                </div>
              </form>
            )}

            {/* Conversation Transcript */}
            <section
              aria-label="Conversation transcript"
              className="space-y-3 rounded-3xl border border-[#1E1612]/10 bg-[#FFFDF9] p-3.5 shadow-sm sm:p-4"
            >
              <div className="flex items-center justify-between border-b border-[#1E1612]/10 pb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#6B574B]">
                  <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
                  Live Conversation
                </span>
                <span className="text-xs font-semibold text-[#6B574B]">
                  {messages.length} message{messages.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="space-y-3.5">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const langMeta = getLanguageMeta(msg.language);

                  if (isUser) {
                    return (
                      <div key={msg.id} className="message-enter flex justify-end">
                        <div className="max-w-[88%] rounded-3xl rounded-br-lg bg-[#1E1612] px-4 py-3 text-[#FAF5EE] shadow-sm sm:max-w-[78%]">
                          <div className="mb-1 flex items-center justify-end gap-1.5">
                            <span className="rounded-md bg-[#D97706]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#FCD34D]">
                              {langMeta.shortLabel}
                            </span>
                            <span className="text-[10px] font-semibold text-[#D7C4B2]">
                              You
                            </span>
                          </div>
                          <p className="text-sm leading-relaxed font-medium">{msg.text}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="message-enter flex flex-col items-start gap-2.5">
                      <div className="w-full max-w-[96%] rounded-3xl rounded-bl-lg border border-[#D97706]/25 bg-[#FAF5EE] p-4 text-[#1E1612] shadow-xs sm:max-w-[88%]">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-[#1E1612] px-2 py-0.5 text-[10px] font-extrabold text-[#FBBF24]">
                              {langMeta.shortLabel}
                            </span>
                            <span className="rounded-full border border-[#1E1612]/15 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#4A3B32]">
                              {formatEngineLabel(msg.engine)} · Response
                            </span>
                            {msg.voiceMode && (
                              <span className="rounded-full bg-[#15803D]/15 px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                                {msg.voiceMode === 'web_speech' ? 'Browser voice' : msg.voiceMode === 'gemini' ? 'Gemini voice' : msg.voiceMode === 'sarvam' ? 'Sarvam voice' : 'Cloud voice'}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                          {playingMessageId === msg.id && (
                            <button type="button" onClick={async () => {
                              if (speechPaused) {
                                if (await resumeSpeaking()) setSpeechPaused(false);
                              } else if (pauseSpeaking()) setSpeechPaused(true);
                            }} aria-label={speechPaused ? 'Resume voice reply' : 'Pause voice reply'}
                              className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#D97706]/35 bg-white px-3.5 text-xs font-bold text-[#1E1612] hover:bg-[#FEF3C7]">
                              {speechPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                              <span>{speechPaused ? 'Resume' : 'Pause'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              markUserInteraction();
                              setAutoplayBlocked(false);
                              if (muted) setMuted(false);
                              mutedRef.current = false;
                              speakMessage(msg.text, msg.language, { messageId: msg.id });
                            }}
                            aria-label="Replay voice reply"
                            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#D97706]/35 bg-white px-3.5 text-xs font-bold text-[#1E1612] hover:bg-[#FEF3C7]"
                          >
                            <Volume2 className="h-4 w-4 text-[#C2410C]" />
                            <span>Replay</span>
                          </button>
                          </div>
                        </div>

                        <p className="text-sm leading-relaxed font-medium text-[#1E1612] sm:text-base">
                          {msg.text}
                        </p>

                        {/* Interactive Recommended Dish Cards */}
                        {Array.isArray(msg.recommendedDishes) &&
                          msg.recommendedDishes.length > 0 && (
                            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                              {msg.recommendedDishes.map((rawDish) => {
                                const dish =
                                  (rawDish?.id && menuById.get(rawDish.id)) || rawDish;
                                if (!dish) return null;
                                const { regionalScript, transliteration } = formatDishNames(
                                  dish,
                                  msg.language || activeLang
                                );
                                const qty = cartQtyMap.get(dish.id) || 0;
                                const isBusy = busyDishId === dish.id;
                                const soldOut = dish.available === false;

                                return (
                                  <div
                                    key={dish.id || transliteration}
                                    className="flex flex-col justify-between rounded-2xl border border-[#1E1612]/15 bg-white p-3 shadow-xs"
                                  >
                                    <div className="flex items-start gap-3">
                                      <DishImage
                                        src={dish.image}
                                        alt={transliteration}
                                        soldOut={soldOut}
                                        wrapperClassName="h-16 w-16 shrink-0 rounded-xl border border-[#1E1612]/10 sm:h-20 sm:w-20 cursor-pointer"
                                        className="h-16 w-16 object-cover sm:h-20 sm:w-20"
                                      >
                                        <button
                                          type="button"
                                          onClick={() => setSelectedDish(dish)}
                                          aria-label={`View ${transliteration} details`}
                                          className="absolute inset-0 focus:outline-none"
                                        />
                                      </DishImage>

                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <VegMarker diet={dish.diet} size="sm" />
                                            <SpiceMeter level={dish.spiceLevel} compact />
                                            {soldOut && (
                                              <span className="rounded-full bg-[#B91C1C] px-2 py-0.5 text-[10px] font-bold text-white">
                                                Sold Out
                                              </span>
                                            )}
                                          </div>
                                          <span className="shrink-0 text-sm font-extrabold tabular-nums text-[#1E1612]">
                                            ₹{dish.price}
                                          </span>
                                        </div>

                                        {regionalScript && (
                                          <p className="mt-1 text-sm font-bold text-[#C2410C]">
                                            {regionalScript}
                                          </p>
                                        )}
                                        <h4 className="font-display text-base font-bold leading-snug text-[#1E1612]">
                                          {transliteration}
                                        </h4>
                                      </div>
                                    </div>

                                    <div className="mt-2.5 flex items-center gap-1.5 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedDish(dish)}
                                        className="inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border border-[#1E1612]/15 bg-[#FAF5EE] px-3 text-xs font-bold text-[#1E1612] hover:bg-[#F3E9DA]"
                                      >
                                        <Info className="h-3.5 w-3.5 text-[#D97706]" />
                                        Details
                                      </button>

                                      {soldOut ? (
                                        <button
                                          type="button"
                                          onClick={() => handleSeeSimilarFromMenu(dish)}
                                          className="min-h-12 flex-1 rounded-xl bg-[#D97706] px-2.5 text-xs font-bold text-[#1E1612]"
                                        >
                                          See similar
                                        </button>
                                      ) : qty > 0 ? (
                                        <div className="flex flex-1 items-center justify-between rounded-xl bg-[#1E1612] p-0.5 text-white">
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => handleUpdateQty(dish.id, qty - 1)}
                                            aria-label={`Decrease ${transliteration}`}
                                            className="inline-flex h-12 w-12 items-center justify-center rounded-lg hover:bg-white/15"
                                          >
                                            <Minus className="h-4 w-4" />
                                          </button>
                                          <span className="text-xs font-extrabold tabular-nums">
                                            {qty}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => handleUpdateQty(dish.id, qty + 1)}
                                            aria-label={`Increase ${transliteration}`}
                                            className="inline-flex h-12 w-12 items-center justify-center rounded-lg bg-[#D97706] text-[#1E1612]"
                                          >
                                            <Plus className="h-4 w-4" />
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleAddDish(dish.id)}
                                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-1 rounded-xl bg-[#15803D] px-3 text-xs font-extrabold text-white hover:bg-[#166534] disabled:opacity-60"
                                        >
                                          <Plus className="h-3.5 w-3.5" />
                                          Add
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
              <form className="flex items-center gap-2 border-t border-[#1E1612]/10 pt-3" onSubmit={(event) => {
                event.preventDefault();
                const text = chatDraft.trim();
                if (!text || micState === 'processing' || micState === 'listening') return;
                setChatDraft('');
                handleSendMessage(text, activeLang);
              }}>
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(event) => setChatDraft(event.target.value)}
                  placeholder="Ask about dishes or your order…"
                  aria-label="Type a message to the dining assistant"
                  disabled={micState === 'processing' || micState === 'listening'}
                  className="min-h-12 min-w-0 flex-1 rounded-2xl border border-[#1E1612]/20 bg-white px-4 text-sm text-[#1E1612] placeholder:text-[#6B574B] disabled:opacity-60"
                />
                <button type="submit" disabled={!chatDraft.trim() || micState === 'processing' || micState === 'listening'} aria-label="Send chat message" className="inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-2xl bg-[#C2410C] px-4 text-sm font-bold text-white hover:bg-[#9A3412] disabled:opacity-50">
                  <Send className="h-4 w-4" /><span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </section>
          </div>
        )}
      </main>

      {/* Persistent Bottom Cart Bar + Drawer */}
      <CartBarAndDrawer
        cart={cart}
        activeLang={activeLang}
        menuById={menuById}
        drawerOpen={drawerOpen}
        onToggleDrawer={setDrawerOpen}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onReviewOrder={handleReviewOrder}
        busyDishId={busyDishId}
        reviewLoading={reviewLoading}
      />

      {/* Confirm Order Sheet */}
      <ConfirmOrderModal
        snapshot={confirmSnapshot}
        activeLang={activeLang}
        menuById={menuById}
        submitting={confirmSubmitting}
        error={confirmError}
        onConfirm={handleConfirmPlaceOrder}
        onCancel={() => {
          if (confirmSnapshot?.preparedAt) {
            dismissedConfirmAtRef.current = confirmSnapshot.preparedAt;
          }
          setConfirmSnapshot(null);
          setConfirmError('');
        }}
      />

      {/* Dish Details Modal */}
      <DishDetailsModal
        dish={selectedDish ? menuById.get(selectedDish.id) || selectedDish : null}
        activeLang={activeLang}
        cartQty={selectedDish ? cartQtyMap.get(selectedDish.id) || 0 : 0}
        userAllergies={dietaryPrefs?.allergies || []}
        onClose={() => setSelectedDish(null)}
        onAdd={handleAddDish}
        onUpdateQty={handleUpdateQty}
        onSeeSimilar={handleSeeSimilarFromMenu}
      />

      {/* Dietary Preferences Modal */}
      {dietaryModalOpen && (
        <DietaryModal
          dietaryPrefs={dietaryPrefs}
          onSave={handleSaveDietary}
          onClose={() => setDietaryModalOpen(false)}
        />
      )}
    </div>
  );
}
