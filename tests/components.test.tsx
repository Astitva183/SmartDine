import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { before } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MenuItem } from '../shared/src/index.ts';
import { createEmptyTableState } from '../client/src/data/mockWaiterData.ts';

// Ensure React global is present before loading TSX components
(globalThis as unknown as { React: typeof React }).React = React;

let OrderLineCard: typeof import('../client/src/components/waiter/OrderLineCard.tsx').OrderLineCard;
let AlertBanners: typeof import('../client/src/components/waiter/AlertBanners.tsx').AlertBanners;
let QuestionCard: typeof import('../client/src/components/waiter/QuestionCard.tsx').QuestionCard;
let TopBar: typeof import('../client/src/components/waiter/TopBar.tsx').TopBar;
let MicAndActionDock: typeof import('../client/src/components/waiter/MicAndActionDock.tsx').MicAndActionDock;
let TicketCard: typeof import('../client/src/components/chef/TicketCard.tsx').TicketCard;
let ChefMenuTab: typeof import('../client/src/components/chef/ChefMenuTab.tsx').ChefMenuTab;
let PrintTicketModal: typeof import('../client/src/components/chef/PrintTicketModal.tsx').PrintTicketModal;
let VoiceWaveform: typeof import('../client/src/components/ui/VoiceWaveform.tsx').VoiceWaveform;
let WaiterMenuBrowser: typeof import('../client/src/components/waiter/WaiterMenuBrowser.tsx').WaiterMenuBrowser;
let MemoryRouter: typeof import('react-router-dom').MemoryRouter;
let TranscriptStrip: typeof import('../client/src/components/waiter/TranscriptStrip.tsx').TranscriptStrip;

before(async () => {
  ({ OrderLineCard } = await import('../client/src/components/waiter/OrderLineCard.tsx'));
  ({ AlertBanners } = await import('../client/src/components/waiter/AlertBanners.tsx'));
  ({ QuestionCard } = await import('../client/src/components/waiter/QuestionCard.tsx'));
  ({ TopBar } = await import('../client/src/components/waiter/TopBar.tsx'));
  ({ MicAndActionDock } = await import('../client/src/components/waiter/MicAndActionDock.tsx'));
  ({ TicketCard } = await import('../client/src/components/chef/TicketCard.tsx'));
  ({ ChefMenuTab } = await import('../client/src/components/chef/ChefMenuTab.tsx'));
  ({ PrintTicketModal } = await import('../client/src/components/chef/PrintTicketModal.tsx'));
  ({ VoiceWaveform } = await import('../client/src/components/ui/VoiceWaveform.tsx'));
  ({ WaiterMenuBrowser } = await import('../client/src/components/waiter/WaiterMenuBrowser.tsx'));
  // Dynamic import so the router context matches the ESM build the components use
  ({ MemoryRouter } = await import('react-router-dom'));
  ({ TranscriptStrip } = await import('../client/src/components/waiter/TranscriptStrip.tsx'));
});

const seedMenu = JSON.parse(
  fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')
) as MenuItem[];

const menuById = new Map(seedMenu.map((item) => [item.id, item]));
const masalaDosa = menuById.get('masala_dosa')!;
const tea = menuById.get('tea')!;

test('OrderLineCard renders accessible controls, badges, and Can\'t do / Unavailable callouts', () => {
  const html = renderToStaticMarkup(
    <OrderLineCard
      line={{
        lineId: 'line-1',
        menuItemId: 'masala_dosa',
        quantity: 2,
        modifiers: ['no onion', 'extra crispy'],
        itemStatus: 'cannot_make',
        changeMarker: 'changed',
        changeNote: 'Qty 2',
      }}
      menuItem={masalaDosa}
      onIncrement={() => {}}
      onDecrement={() => {}}
      onRemoveLine={() => {}}
      onRemoveModifier={() => {}}
      onOpenModifierPicker={() => {}}
    />
  );

  assert.match(html, /Masala Dosa/);
  assert.match(html, /Changed/);
  assert.match(html, /\(Qty 2\)/);
  assert.match(html, /Can&#x27;t do|Can't do/);
  assert.match(html, /Kitchen can&#x27;t make this dish|Kitchen can't make this dish/);
  assert.match(html, /aria-label="Increase Masala Dosa quantity"/);
  assert.match(html, /aria-label="Decrease Masala Dosa quantity"/);
  assert.match(html, /aria-label="Remove Masala Dosa"/);
  assert.match(html, /no onion/);

  const unavailDraftHtml = renderToStaticMarkup(
    <OrderLineCard
      line={{
        lineId: 'line-2',
        menuItemId: 'tea',
        quantity: 1,
        modifiers: [],
        itemStatus: 'new',
        changeMarker: 'none',
      }}
      menuItem={{ ...tea, available: false }}
      onIncrement={() => {}}
      onDecrement={() => {}}
      onRemoveLine={() => {}}
      onRemoveModifier={() => {}}
      onOpenModifierPicker={() => {}}
    />
  );
  assert.match(unavailDraftHtml, /Unavailable/);
  assert.match(unavailDraftHtml, /Marked unavailable by kitchen/);

  const unavailPostSendNewHtml = renderToStaticMarkup(
    <OrderLineCard
      line={{
        lineId: 'line-3',
        menuItemId: 'tea',
        quantity: 1,
        modifiers: [],
        itemStatus: 'new',
        changeMarker: 'new',
        changeNote: 'New item',
      }}
      menuItem={{ ...tea, available: false }}
      onIncrement={() => {}}
      onDecrement={() => {}}
      onRemoveLine={() => {}}
      onRemoveModifier={() => {}}
      onOpenModifierPicker={() => {}}
    />
  );
  assert.match(unavailPostSendNewHtml, /Unavailable/);
});

test('AlertBanners renders offline, error, menu broadcast, unavailable alternatives policy, and alreadyStarted dialog', () => {
  const hiddenAltHtml = renderToStaticMarkup(
    <AlertBanners
      isOffline={true}
      onReconnect={() => {}}
      errorMessage="Mic blocked"
      onRetryError={() => {}}
      onDismissError={() => {}}
      unavailableItems={[
        {
          requested: 'Filter Coffee',
          alternatives: ['Tea', 'Badam Milk'],
          alternatives_requested: false,
        },
      ]}
      revealedAlternatives={{}}
      onRequestAlternatives={() => {}}
      onPickAlternative={() => {}}
      onDismissUnavailable={() => {}}
      unknownItems={['pizza']}
      onDismissUnknown={() => {}}
      unsupportedModifiers={[
        {
          menu_item_id: 'masala_dosa',
          item_name: 'Masala Dosa',
          modifier: 'without chutney',
          valid_options: ['no onion', 'extra crispy'],
        },
      ]}
      onKeepSpecialNote={() => {}}
      onUseValidModifier={() => {}}
      onDismissUnsupportedModifier={() => {}}
      kitchenToast={{
        id: 't1',
        tableNumber: 1,
        itemName: 'Filter Coffee',
        status: 'cannot_make',
        message: 'Marked unavailable for everyone',
        isMenuBroadcast: true,
      }}
      onDismissToast={() => {}}
      alreadyStartedPrompt={{
        lineId: 'l1',
        dishName: 'Plain Dosa',
        actionLabel: 'Remove Plain Dosa',
        pendingAction: () => {},
      }}
      onConfirmAlreadyStarted={() => {}}
      onCancelAlreadyStarted={() => {}}
    />
  );

  assert.match(hiddenAltHtml, /Connection lost/);
  assert.match(hiddenAltHtml, /Menu update from the kitchen/);
  assert.match(hiddenAltHtml, /Show alternatives/);
  assert.equal(/Add Tea/.test(hiddenAltHtml), false, 'Alternatives hidden until requested');
  assert.match(hiddenAltHtml, /Not found on menu: pizza/);
  assert.match(hiddenAltHtml, /Unsupported modifier on Masala Dosa/);
  assert.match(hiddenAltHtml, /Chef has already started Plain Dosa/);
});

test('TicketCard enforces dietary acknowledgement, Can\'t do button, and safe sole-cancelled footer', () => {
  const dietaryTicketHtml = renderToStaticMarkup(
    <TicketCard
      ticket={{
        id: 't-1',
        tableNumber: 4,
        waiterName: 'Karthik',
        status: 'sent',
        revision: 2,
        createdAtMs: Date.now() - 60_000,
        updatedAtMs: Date.now(),
        hasUnacknowledgedChanges: true,
        items: [
          {
            id: 'i-1',
            menuItemId: 'masala_dosa',
            quantity: 1,
            modifiers: ['no onion'],
            itemStatus: 'new',
            changeMarker: 'changed',
            changeNote: '+ no onion',
          },
          {
            id: 'i-2',
            menuItemId: 'tea',
            quantity: 1,
            modifiers: [],
            itemStatus: 'cannot_make',
            changeMarker: 'none',
          },
        ],
      }}
      nowMs={Date.now()}
      menuById={menuById}
      onUpdateItemStatus={() => {}}
      onAcknowledgeRemoval={() => {}}
      onMarkItemUnavailableForAll={() => {}}
      onReadyAll={() => {}}
      onCloseTicket={() => {}}
      onPrintTicket={() => {}}
    />
  );

  assert.match(dietaryTicketHtml, /Table 4/);
  assert.match(dietaryTicketHtml, /Rev 2/);
  assert.match(dietaryTicketHtml, /Dietary instruction relayed/);
  assert.match(dietaryTicketHtml, /Confirm dietary items first/);
  assert.match(dietaryTicketHtml, /Also mark unavailable for everyone/);

  const soleCannotMakeHtml = renderToStaticMarkup(
    <TicketCard
      ticket={{
        id: 't-2',
        tableNumber: 7,
        waiterName: 'Karthik',
        status: 'in_progress',
        revision: 1,
        createdAtMs: Date.now() - 30_000,
        updatedAtMs: Date.now(),
        hasUnacknowledgedChanges: false,
        items: [
          {
            id: 'i-3',
            menuItemId: 'masala_dosa',
            quantity: 1,
            modifiers: [],
            itemStatus: 'cannot_make',
            changeMarker: 'none',
          },
        ],
      }}
      nowMs={Date.now()}
      menuById={menuById}
      onUpdateItemStatus={() => {}}
      onAcknowledgeRemoval={() => {}}
      onMarkItemUnavailableForAll={() => {}}
      onReadyAll={() => {}}
      onCloseTicket={() => {}}
      onPrintTicket={() => {}}
    />
  );

  assert.match(soleCannotMakeHtml, /Nothing left to cook/);
  assert.match(soleCannotMakeHtml, /Clear ticket/);
  assert.equal(/Ticket ready/i.test(soleCannotMakeHtml), false, 'Cannot-make ticket must not claim Ticket ready');

  const soleAckedRemovedHtml = renderToStaticMarkup(
    <TicketCard
      ticket={{
        id: 't-3',
        tableNumber: 8,
        waiterName: 'Karthik',
        status: 'in_progress',
        revision: 2,
        createdAtMs: Date.now() - 30_000,
        updatedAtMs: Date.now(),
        hasUnacknowledgedChanges: false,
        items: [
          {
            id: 'i-4',
            menuItemId: 'masala_dosa',
            quantity: 1,
            modifiers: [],
            itemStatus: 'removed',
            changeMarker: 'none',
            removalAcknowledged: true,
          },
        ],
      }}
      nowMs={Date.now()}
      menuById={menuById}
      onUpdateItemStatus={() => {}}
      onAcknowledgeRemoval={() => {}}
      onMarkItemUnavailableForAll={() => {}}
      onReadyAll={() => {}}
      onCloseTicket={() => {}}
      onPrintTicket={() => {}}
    />
  );

  assert.match(soleAckedRemovedHtml, /Nothing left to cook/);
  assert.match(soleAckedRemovedHtml, /Clear ticket/);
  assert.match(soleAckedRemovedHtml, /<button[^>]*disabled[^>]*>[\s\S]*Nothing left to cook/);
  assert.equal(/Acknowledge removal/.test(soleAckedRemovedHtml), false);
  assert.equal(/Ticket ready/i.test(soleAckedRemovedHtml), false, 'Acknowledged-removed ticket must not claim Ticket ready');

  // Ready ticket created 25 mins ago freezes timer at updatedAtMs (2m) instead of turning pulsing red "Late"
  const oldCreatedAtMs = Date.now() - 25 * 60_000;
  const readyTicketHtml = renderToStaticMarkup(
    <TicketCard
      ticket={{
        id: 't-ready-old',
        tableNumber: 2,
        waiterName: 'Karthik',
        status: 'ready',
        revision: 1,
        createdAtMs: oldCreatedAtMs,
        updatedAtMs: oldCreatedAtMs + 125_000,
        hasUnacknowledgedChanges: false,
        items: [
          {
            id: 'i-ready-1',
            menuItemId: 'idli',
            quantity: 2,
            modifiers: [],
            itemStatus: 'ready',
            changeMarker: 'none',
          },
        ],
      }}
      nowMs={Date.now()}
      menuById={menuById}
      onUpdateItemStatus={() => {}}
      onAcknowledgeRemoval={() => {}}
      onMarkItemUnavailableForAll={() => {}}
      onReadyAll={() => {}}
      onCloseTicket={() => {}}
      onPrintTicket={() => {}}
    />
  );
  assert.match(readyTicketHtml, /02:05/);
  assert.match(readyTicketHtml, /All ready/);
  assert.equal(/Late|Getting long|animate-pulse/.test(readyTicketHtml), false);
});

test('PrintTicketModal excludes removed/cannot_make items and marks NEW, CHANGED, and DIETARY notes', () => {
  const kotHtml = renderToStaticMarkup(
    <PrintTicketModal
      ticket={{
        id: 't-print',
        tableNumber: 6,
        waiterName: 'Karthik',
        status: 'in_progress',
        revision: 2,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasUnacknowledgedChanges: true,
        items: [
          {
            id: 'i-1',
            menuItemId: 'masala_dosa',
            quantity: 1,
            modifiers: ['no onion', 'extra crispy'],
            itemStatus: 'acknowledged',
            changeMarker: 'changed',
            changeNote: '+ extra crispy',
          },
          {
            id: 'i-2',
            menuItemId: 'idli',
            quantity: 2,
            modifiers: [],
            itemStatus: 'new',
            changeMarker: 'new',
            changeNote: 'New item',
          },
          {
            id: 'i-3',
            menuItemId: 'tea',
            quantity: 1,
            modifiers: [],
            itemStatus: 'removed',
            changeMarker: 'removed',
          },
          {
            id: 'i-4',
            menuItemId: 'kesari_bath',
            quantity: 1,
            modifiers: [],
            itemStatus: 'cannot_make',
            changeMarker: 'none',
          },
        ],
      }}
      menuById={menuById}
      onClose={() => {}}
    />
  );

  assert.match(kotHtml, /UPDATED TICKET · REV 2/);
  assert.match(kotHtml, /Masala Dosa/);
  assert.match(kotHtml, /\[CHANGED: \+ extra crispy\]/);
  assert.match(kotHtml, /\[DIETARY\] no onion/);
  assert.match(kotHtml, /\[NEW\]/);
  assert.equal(/Kesari Bath/.test(kotHtml), false, 'cannot_make item excluded from active KOT');
  assert.equal(/\bTea\b/.test(kotHtml), false, 'removed item excluded from active KOT');
});

test('TopBar, QuestionCard, MicAndActionDock, and ChefMenuTab render valid accessible controls', () => {
  const tables = {
    1: createEmptyTableState(1),
    2: createEmptyTableState(2),
    3: createEmptyTableState(3),
    4: createEmptyTableState(4),
    5: createEmptyTableState(5),
    6: createEmptyTableState(6),
    7: createEmptyTableState(7),
    8: createEmptyTableState(8),
  };

  const topHtml = renderToStaticMarkup(
    <MemoryRouter>
    <TopBar
      tables={tables}
      activeTable={1}
      onSelectTable={() => {}}
      connectionStatus="connected"
      isMuted={false}
      onToggleMute={() => {}}
      onOpenDemoLab={() => {}}
    />
    </MemoryRouter>
  );
  assert.match(topHtml, /aria-label="Table selector"/);
  assert.match(topHtml, /aria-pressed="false"/);
  assert.match(topHtml, /Live/);

  const transcriptHtml = renderToStaticMarkup(
    <TranscriptStrip
      lastParsedTranscript="Two dosa, one no onion"
      pendingTranscript={null}
      pendingProvider={null}
      onChangePendingTranscript={() => {}}
      onConfirmParsePending={() => {}}
      onDiscardPending={() => {}}
      isListening={false}
      isTranscribing={false}
      sttProvider="sarvam"
      onToggleSttProvider={() => {}}
      browserSttSupported={true}
      languageHint="kn-IN"
      onCycleLanguageHint={() => {}}
      processedSeconds={0.8}
    />
  );
  assert.match(transcriptHtml, /Read in 0\.8s/);
  assert.match(transcriptHtml, /Two dosa, one no onion/);

  const qHtml = renderToStaticMarkup(
    <QuestionCard
      questionState={{
        question: 'Which dosa: Masala, Plain, or Set?',
        options: ['Masala Dosa', 'Plain Dosa', 'Set Dosa'],
        ambiguityType: 'item',
      }}
      onSelectOption={() => {}}
      onEditTranscript={() => {}}
      onDismiss={() => {}}
    />
  );
  assert.match(qHtml, /Which dosa: Masala, Plain, or Set\?/);
  assert.match(qHtml, /Tap the dish, or say it/);
  assert.match(qHtml, /Edit transcript instead/);

  const dockHtml = renderToStaticMarkup(
    <MicAndActionDock
      micState="idle"
      sttProvider="sarvam"
      recordingSeconds={0}
      onMicTap={() => {}}
      onSubmitTypedText={() => {}}
      canSend={false}
      hasQuestionPending={true}
      ticketStatus="draft"
      revision={1}
      hasUnsentEdits={false}
      activeLineCount={1}
      orderTotal={90}
      currencySymbol="₹"
      onSendToKitchen={() => {}}
    />
  );
  assert.match(dockHtml, /Resolve the items above first/);

  const menuTabHtml = renderToStaticMarkup(
    <ChefMenuTab menu={seedMenu.slice(0, 3)} onToggleAvailability={() => {}} />
  );
  assert.match(menuTabHtml, /role="switch"/);
  assert.match(menuTabHtml, /aria-label="Search menu items"/);
});

test('VoiceWaveform & WaiterMenuBrowser render live audio bands, quick-add controls, and unavailable guards', () => {
  const inactiveWave = renderToStaticMarkup(<VoiceWaveform active={false} />);
  assert.equal(inactiveWave, '');

  const liveWave = renderToStaticMarkup(
    <VoiceWaveform active={true} levels={[0.2, 0.4, 0.85, 0.5, 0.9, 0.3, 0.6, 0.4, 0.25]} />
  );
  assert.match(liveWave, /data-testid="voice-waveform"/);
  assert.match(liveWave, /scaleY\(0\.85\)/);

  const browserHtml = renderToStaticMarkup(
    <WaiterMenuBrowser
      menu={seedMenu}
      orderLines={[
        {
          lineId: 'l1',
          menuItemId: 'masala_dosa',
          quantity: 2,
          modifiers: [],
          itemStatus: 'new',
          changeMarker: 'none',
        },
      ]}
      onAddDish={() => {}}
      onDecrementDish={() => {}}
    />
  );
  assert.match(browserHtml, /aria-label="Search menu dishes"/);
  assert.match(browserHtml, /2 in order/);
  assert.match(browserHtml, /aria-label="Add one more Masala Dosa"/);
  assert.match(browserHtml, /Unavailable/);
});
