import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { before } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MenuItem } from '../shared/src/index.ts';

// Ensure React global is present before loading TSX components
(globalThis as unknown as { React: typeof React }).React = React;

let TicketCard: typeof import('../client/src/components/chef/TicketCard.tsx').TicketCard;
let ChefMenuTab: typeof import('../client/src/components/chef/ChefMenuTab.tsx').ChefMenuTab;
let chefTicketToReceipt: typeof import('../client/src/components/chef/PrintTicketModal.tsx').chefTicketToReceipt;
let Receipt: typeof import('../client/src/components/receipt/Receipt.tsx').Receipt;
let VoiceWaveform: typeof import('../client/src/components/ui/VoiceWaveform.tsx').VoiceWaveform;
let MemoryRouter: typeof import('react-router-dom').MemoryRouter;

before(async () => {
  ({ TicketCard } = await import('../client/src/components/chef/TicketCard.tsx'));
  ({ ChefMenuTab } = await import('../client/src/components/chef/ChefMenuTab.tsx'));
  ({ chefTicketToReceipt } = await import('../client/src/components/chef/PrintTicketModal.tsx'));
  ({ Receipt } = await import('../client/src/components/receipt/Receipt.tsx'));
  ({ VoiceWaveform } = await import('../client/src/components/ui/VoiceWaveform.tsx'));
  // Dynamic import so the router context matches the ESM build the components use
  ({ MemoryRouter } = await import('react-router-dom'));
});

const seedMenu = JSON.parse(
  fs.readFileSync(path.resolve('data/seed_menu.json'), 'utf-8')
) as MenuItem[];

const menuById = new Map(seedMenu.map((item) => [item.id, item]));
const masalaDosa = menuById.get('masala_dosa')!;
const tea = menuById.get('tea')!;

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

test('Kitchen ticket slip excludes removed/cannot_make items and marks NEW, CHANGED, and DIETARY notes', () => {
  const receipt = chefTicketToReceipt(
    {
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
    },
    menuById
  );
  const kotHtml = renderToStaticMarkup(<Receipt data={receipt} kind="kot" />);

  assert.match(kotHtml, /UPDATED · REV 2/);
  assert.match(kotHtml, /Masala Dosa/);
  assert.match(kotHtml, /CHANGED/);
  assert.match(kotHtml, /\+ extra crispy/);
  assert.match(kotHtml, /!! no onion/);
  assert.match(kotHtml, /NEW/);
  assert.equal(/Kesari Bath/.test(kotHtml), false, 'cannot_make item excluded from active KOT');
  assert.equal(/\bTea\b/.test(kotHtml), false, 'removed item excluded from active KOT');

  const billHtml = renderToStaticMarkup(<Receipt data={receipt} kind="bill" />);
  assert.match(billHtml, /Tax invoice/);
  assert.match(billHtml, /CGST 2\.5%/);
  assert.equal(/Kesari Bath/.test(billHtml), false, 'cannot_make item is not billed');
});


test('Chef menu tab and voice waveform still render their controls', () => {
  const menuTabHtml = renderToStaticMarkup(<ChefMenuTab menu={seedMenu.slice(0, 3)} onToggleAvailability={() => {}} />);
  assert.match(menuTabHtml, /role="switch"/);
  assert.match(menuTabHtml, /aria-label="Search menu items"/);
  assert.equal(renderToStaticMarkup(<VoiceWaveform active={false} />), '');
  assert.match(renderToStaticMarkup(<VoiceWaveform active levels={[0.2, 0.4, 0.85, 0.5, 0.9, 0.3, 0.6, 0.4, 0.25]} />), /scaleY\(0\.85\)/);
});

test('Diner app: allergens are words on every dish, what the table avoids is flagged, and sample reviews say so', async () => {
  const { toDinerMenuItem } = await import('../server/src/diner/menuDetails.ts');
  const { MenuPanel } = await import('../client/src/components/diner/MenuPanel.tsx');
  const { DishSheet } = await import('../client/src/components/diner/DishSheet.tsx');
  const { LanguageWelcome } = await import('../client/src/components/diner/LanguageWelcome.tsx');
  const { OrderPanel } = await import('../client/src/components/diner/OrderPanel.tsx');
  const { ReviewsSheet } = await import('../client/src/components/diner/ReviewsSheet.tsx');
  const { LangContext } = await import('../client/src/diner/i18n.ts');
  const { MotionConfig } = await import('motion/react');
  const dinerMenu = seedMenu.map(toDinerMenuItem);
  const emptyCart = { lines: [], item_count: 0, subtotal: 0 };
  const reviews = JSON.parse(fs.readFileSync(path.resolve('data/sample_reviews.json'), 'utf-8'));
  const payload = {
    source: 'sample' as const,
    place: { name: 'Namma Darshini', rating: 4.5, total: 12, maps_url: null },
    reviews: reviews.reviews.map((r: object) => ({ ...r, author_photo: null })),
    smartdine: { average: null, count: 0 },
  };
  const noop = () => {};

  const menuHtml = renderToStaticMarkup(
    <MenuPanel menu={dinerMenu} cart={emptyCart} preferences={{ avoid: ['nuts'] }} reviews={payload} onAdd={noop} onDecrement={noop} onOpenDish={noop} onViewPhoto={noop} onOpenAllergies={noop} onOpenReviews={noop} />
  );
  assert.match(menuHtml, /Has something you avoid: Tree nuts/, 'a cashew dish is flagged for a table that avoids nuts');
  assert.match(menuHtml, /Has something you avoid: Peanuts/, 'vangi bath (peanuts) is flagged too');
  assert.match(menuHtml, /Contains/);
  assert.match(menuHtml, /aria-label="Vegetarian"/);

  const kesari = dinerMenu.find((m) => m.id === 'kesari_bath')!;
  const dishHtml = renderToStaticMarkup(
    <MotionConfig reducedMotion="always">
      <DishSheet dish={kesari} preferences={{ avoid: ['nuts'] }} reviews={payload} checkRequested={false} onClose={noop} onAdd={noop} onAllergyCheck={noop} />
    </MotionConfig>
  );
  assert.match(dishHtml, /Allergy information/);
  assert.match(dishHtml, /Ask staff to check with the cook/);
  assert.match(dishHtml, /asafoetida/);
  assert.match(dishHtml, /cashew/i);
  assert.match(dishHtml, /What diners say/);
  assert.match(dishHtml, /Sample reviews for the demo/);

  const welcome = renderToStaticMarkup(<LanguageWelcome restaurant="Namma Darshini" tableNumber={4} busy={null} error={null} onPick={noop} />);
  for (const word of ['Welcome', 'नमस्ते', 'ನಮಸ್ಕಾರ', 'வணக்கம்', 'నమస్కారం', 'നമസ്കാരം']) assert.ok(welcome.includes(word), word);

  const order = {
    ticket_id: 't1', order_code: 'SD-04-1234', table_number: 4, stage: 'preparing' as const, stage_index: 1, placed_at: new Date().toISOString(),
    estimate_minutes: 8, note: 'less oil', has_feedback: false,
    items: [{ id: 'i1', menu_item_id: 'idli', name: 'Idli', quantity: 2, modifiers: [], status: 'preparing' as const, unit_price: 40 }],
  };
  const orderHtml = renderToStaticMarkup(
    <LangContext.Provider value="kn">
      <OrderPanel cart={emptyCart} order={order} orderNote="" closed={false} placing={false} loyalty={null} feedbackSent={false}
        onSetQty={noop} onNote={noop} onPlace={noop} onBrowse={noop} onBill={noop} onAskBill={noop} onFeedback={async () => {}} onLoyalty={async () => {}} onNewVisit={noop} />
    </LangContext.Provider>
  );
  assert.match(orderHtml, /ತಯಾರಾಗುತ್ತಿದೆ/, 'the stage is in the table language');
  assert.match(orderHtml, /~8/);
  assert.match(orderHtml, /aria-current="step"/);
  assert.match(orderHtml, /WhatsApp/);

  const reviewsHtml = renderToStaticMarkup(
    <MotionConfig reducedMotion="always">
      <ReviewsSheet reviews={payload} menuById={new Map(dinerMenu.map((m) => [m.id, m]))} onClose={noop} />
    </MotionConfig>
  );
  assert.match(reviewsHtml, /Sample reviews for the demo/);
  assert.doesNotMatch(reviewsHtml, /From Google Maps/, 'samples are never labelled as Google reviews');
});
