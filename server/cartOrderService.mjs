import { RESTAURANT_INFO } from '../shared/menuData.mjs';
import {
  ORDER_STATUSES,
  normalizeTableId,
  getSession,
  updateSession,
  mutateState,
  getOrdersFromStore,
  getWaiterCallsFromStore,
  emitStoreEvent,
  createDefaultSession,
} from './store.mjs';
import {
  getEffectiveMenu,
  resolveDish,
  findSimilarAvailableDishes,
  checkDishDietaryConflicts,
  setDishAvailability,
} from './menuService.mjs';

const MAX_ITEM_QUANTITY = 50;

function getMenuMap() {
  const map = new Map();
  for (const dish of getEffectiveMenu({ includeUnavailable: true })) {
    map.set(dish.id, dish);
  }
  return map;
}

function parsePositiveInt(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > MAX_ITEM_QUANTITY) {
    return null;
  }
  return num;
}

function normalizeNotes(notes) {
  return String(notes ?? '').trim().slice(0, 200);
}

/**
 * Compute server-side cart representation with live menu prices and totals.
 */
export function viewCart({ tableId } = {}) {
  const id = normalizeTableId(tableId);
  const session = getSession(id);
  const menuMap = getMenuMap();

  const items = [];
  let itemCount = 0;
  let subtotal = 0;

  for (const entry of session.cart || []) {
    const dish = menuMap.get(entry.dishId);
    if (!dish) continue;
    const qty = Math.max(1, Math.trunc(Number(entry.quantity) || 1));
    const unitPrice = dish.price;
    const lineTotal = unitPrice * qty;
    itemCount += qty;
    subtotal += lineTotal;

    items.push({
      dishId: dish.id,
      name: dish.name,
      transliteration: dish.transliteration,
      category: dish.category,
      diet: dish.diet,
      unitPrice,
      quantity: qty,
      lineTotal,
      notes: entry.notes || '',
      available: dish.available,
      prepTimeMins: dish.prepTimeMins,
    });
  }

  return {
    tableId: id,
    items,
    itemCount,
    subtotal,
    total: subtotal,
    currency: RESTAURANT_INFO.currency,
    currencySymbol: RESTAURANT_INFO.currencySymbol,
    awaitingOrderConfirmation: Boolean(session.awaitingOrderConfirmation),
    confirmationSnapshot: session.confirmationSnapshot || null,
  };
}

/**
 * Add a menu dish to the table's cart. Blocks sold-out items and returns similar available alternatives.
 * Never trusts client prices — always computes prices from menuData.
 */
export function addToCart({ tableId, dishIdOrName, quantity = 1, notes = '' } = {}) {
  const id = normalizeTableId(tableId);
  const qty = parsePositiveInt(quantity === undefined || quantity === null ? 1 : quantity);
  if (!qty) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: `Quantity must be a whole number between 1 and ${MAX_ITEM_QUANTITY}.`,
      cart: viewCart({ tableId: id }),
    };
  }

  const { dish, ambiguous, candidates } = resolveDish(dishIdOrName);
  if (!dish) {
    return {
      ok: false,
      code: ambiguous ? 'AMBIGUOUS_DISH' : 'DISH_NOT_FOUND',
      error: ambiguous
        ? `Multiple dishes match "${dishIdOrName}": ${candidates.map((c) => c.transliteration).join(', ')}. Please specify which one.`
        : `Dish "${dishIdOrName}" was not found on the menu.`,
      candidates: ambiguous ? candidates : [],
      cart: viewCart({ tableId: id }),
    };
  }

  const session = getSession(id);

  if (!dish.available) {
    const alternatives = findSimilarAvailableDishes(dish, {
      dietaryPrefs: session.dietaryPrefs,
      limit: 3,
    });
    return {
      ok: false,
      code: 'DISH_SOLD_OUT',
      error: `${dish.transliteration} is currently sold out.`,
      dish,
      alternatives,
      cart: viewCart({ tableId: id }),
    };
  }

  const cleanNotes = normalizeNotes(notes);
  const warnings = checkDishDietaryConflicts(dish, session.dietaryPrefs);

  let capExceeded = false;
  updateSession(id, (draft) => {
    const cart = [...(draft.cart || [])];
    const existingIdx = cart.findIndex(
      (item) =>
        item.dishId === dish.id &&
        normalizeNotes(item.notes).toLowerCase() === cleanNotes.toLowerCase()
    );

    if (existingIdx !== -1) {
      const nextQty = cart[existingIdx].quantity + qty;
      if (nextQty > MAX_ITEM_QUANTITY) {
        capExceeded = true;
        return draft;
      }
      cart[existingIdx] = {
        ...cart[existingIdx],
        quantity: nextQty,
        notes: cleanNotes || cart[existingIdx].notes || '',
      };
    } else {
      cart.push({
        dishId: dish.id,
        quantity: qty,
        notes: cleanNotes,
        addedAt: new Date().toISOString(),
      });
    }

    return {
      ...draft,
      cart,
      awaitingOrderConfirmation: false,
      confirmationSnapshot: null,
    };
  });

  if (capExceeded) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: `Cannot exceed ${MAX_ITEM_QUANTITY} units of a single item in one order.`,
      cart: viewCart({ tableId: id }),
    };
  }

  const cart = viewCart({ tableId: id });
  const updatedItem =
    cart.items.find(
      (item) =>
        item.dishId === dish.id &&
        normalizeNotes(item.notes).toLowerCase() === cleanNotes.toLowerCase()
    ) || null;

  emitStoreEvent('cart_updated', { tableId: id, cart });

  return {
    ok: true,
    action: 'added',
    dish,
    item: updatedItem,
    warnings,
    cart,
  };
}

function findMatchingCartDishId(cartItems, dishIdOrName) {
  const raw = String(dishIdOrName ?? '').trim();
  if (!raw) return null;

  const exactIdMatch = cartItems.find(
    (entry) => entry.dishId.toLowerCase() === raw.toLowerCase()
  );
  if (exactIdMatch) return exactIdMatch.dishId;

  const { dish } = resolveDish(raw);
  if (dish && cartItems.some((entry) => entry.dishId === dish.id)) {
    return dish.id;
  }

  // Fallback: match against cart item dishIds/names if partial match inside cart is unique
  const menuMap = getMenuMap();
  const normRaw = raw.toLowerCase();
  const inCartMatches = [
    ...new Set(
      cartItems
        .map((entry) => menuMap.get(entry.dishId))
        .filter(
          (d) =>
            d &&
            (d.transliteration.toLowerCase().includes(normRaw) ||
              Object.values(d.name || {}).some((n) => String(n).includes(raw)))
        )
        .map((d) => d.id)
    ),
  ];

  return inCartMatches.length === 1 ? inCartMatches[0] : null;
}

/**
 * Remove an item completely or decrement its quantity from the table's cart.
 */
export function removeFromCart({ tableId, dishIdOrName, quantity } = {}) {
  const id = normalizeTableId(tableId);
  const session = getSession(id);

  let removeQty = null;
  if (quantity !== undefined && quantity !== null) {
    removeQty = parsePositiveInt(quantity);
    if (!removeQty) {
      return {
        ok: false,
        code: 'INVALID_QUANTITY',
        error: `Removal quantity must be a whole number between 1 and ${MAX_ITEM_QUANTITY}.`,
        cart: viewCart({ tableId: id }),
      };
    }
  }

  const matchedDishId = findMatchingCartDishId(session.cart || [], dishIdOrName);
  if (!matchedDishId) {
    return {
      ok: false,
      code: 'ITEM_NOT_IN_CART',
      error: `"${dishIdOrName}" is not currently in your cart.`,
      cart: viewCart({ tableId: id }),
    };
  }

  updateSession(id, (draft) => {
    const nextCart = [];
    if (removeQty === null) {
      for (const entry of draft.cart || []) {
        if (entry.dishId !== matchedDishId) nextCart.push(entry);
      }
    } else {
      let remainingToRemove = removeQty;
      // Remove from matching lines (latest first if multiple notes variants exist)
      const reversed = [...(draft.cart || [])].reverse();
      const keptReversed = [];
      for (const entry of reversed) {
        if (entry.dishId === matchedDishId && remainingToRemove > 0) {
          if (entry.quantity > remainingToRemove) {
            keptReversed.push({ ...entry, quantity: entry.quantity - remainingToRemove });
            remainingToRemove = 0;
          } else {
            remainingToRemove -= entry.quantity;
          }
        } else {
          keptReversed.push(entry);
        }
      }
      nextCart.push(...keptReversed.reverse());
    }

    return {
      ...draft,
      cart: nextCart,
      awaitingOrderConfirmation: false,
      confirmationSnapshot: null,
    };
  });

  const cart = viewCart({ tableId: id });
  emitStoreEvent('cart_updated', { tableId: id, cart });

  return {
    ok: true,
    action: 'removed',
    dishId: matchedDishId,
    cart,
  };
}

/**
 * Set an exact quantity for an item in the table's cart (0 removes it).
 */
export function updateCartQuantity({ tableId, dishIdOrName, quantity } = {}) {
  const id = normalizeTableId(tableId);
  const num = Number(quantity);
  if (!Number.isInteger(num) || num < 0 || num > MAX_ITEM_QUANTITY) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: `Quantity must be a whole number between 0 and ${MAX_ITEM_QUANTITY}.`,
      cart: viewCart({ tableId: id }),
    };
  }

  if (num === 0) {
    return removeFromCart({ tableId: id, dishIdOrName });
  }

  const session = getSession(id);
  const matchedDishId = findMatchingCartDishId(session.cart || [], dishIdOrName);
  if (!matchedDishId) {
    return {
      ok: false,
      code: 'ITEM_NOT_IN_CART',
      error: `"${dishIdOrName}" is not currently in your cart.`,
      cart: viewCart({ tableId: id }),
    };
  }

  const dish = getMenuMap().get(matchedDishId);
  if (dish && !dish.available) {
    const alternatives = findSimilarAvailableDishes(dish, {
      dietaryPrefs: session.dietaryPrefs,
      limit: 3,
    });
    return {
      ok: false,
      code: 'DISH_SOLD_OUT',
      error: `${dish.transliteration} is currently sold out.`,
      dish,
      alternatives,
      cart: viewCart({ tableId: id }),
    };
  }

  updateSession(id, (draft) => {
    let updated = false;
    const nextCart = (draft.cart || []).map((entry) => {
      if (!updated && entry.dishId === matchedDishId) {
        updated = true;
        return { ...entry, quantity: num };
      }
      return entry;
    });
    return {
      ...draft,
      cart: nextCart,
      awaitingOrderConfirmation: false,
      confirmationSnapshot: null,
    };
  });

  const cart = viewCart({ tableId: id });
  emitStoreEvent('cart_updated', { tableId: id, cart });

  return {
    ok: true,
    action: 'updated',
    dishId: matchedDishId,
    quantity: num,
    cart,
  };
}

/**
 * Snapshot the current server-priced cart and mark the table awaiting confirmation.
 */
export function prepareOrderConfirmation({ tableId } = {}) {
  const id = normalizeTableId(tableId);
  const cart = viewCart({ tableId: id });

  if (cart.items.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_CART',
      error: 'Your cart is empty. Add at least one dish before confirming your order.',
      cart,
    };
  }

  const unavailableItems = cart.items.filter((item) => !item.available);
  if (unavailableItems.length > 0) {
    return {
      ok: false,
      code: 'DISH_SOLD_OUT',
      error: `Some items in your cart are now sold out: ${unavailableItems.map((i) => i.transliteration).join(', ')}.`,
      unavailableItems,
      cart,
    };
  }

  const confirmationSnapshot = {
    tableId: id,
    items: cart.items,
    itemCount: cart.itemCount,
    subtotal: cart.subtotal,
    total: cart.total,
    currency: cart.currency,
    currencySymbol: cart.currencySymbol,
    preparedAt: new Date().toISOString(),
  };

  updateSession(id, (draft) => ({
    ...draft,
    awaitingOrderConfirmation: true,
    confirmationSnapshot,
  }));

  const updatedCart = viewCart({ tableId: id });
  emitStoreEvent('cart_updated', { tableId: id, cart: updatedCart });

  return {
    ok: true,
    tableId: id,
    awaitingOrderConfirmation: true,
    confirmationSnapshot,
    cart: updatedCart,
  };
}

/**
 * Place a confirmed order into the kitchen queue and clear the table cart.
 * Strictly requires confirmed === true and a non-empty cart.
 */
export function placeOrder({ tableId, confirmed } = {}) {
  const id = normalizeTableId(tableId);

  if (confirmed !== true) {
    return {
      ok: false,
      code: 'CONFIRMATION_REQUIRED',
      error: 'Explicit confirmation (confirmed: true) is required before placing an order.',
      cart: viewCart({ tableId: id }),
    };
  }

  const cart = viewCart({ tableId: id });
  if (cart.items.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_CART',
      error: 'Cannot place an order with an empty cart.',
      cart,
    };
  }

  const unavailableItems = cart.items.filter((item) => !item.available);
  if (unavailableItems.length > 0) {
    return {
      ok: false,
      code: 'DISH_SOLD_OUT',
      error: `Cannot place order because these items became sold out: ${unavailableItems.map((i) => i.transliteration).join(', ')}.`,
      unavailableItems,
      cart,
    };
  }

  const now = new Date().toISOString();
  const orderItems = cart.items.map((item) => ({
    dishId: item.dishId,
    name: item.name,
    transliteration: item.transliteration,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    lineTotal: item.unitPrice * item.quantity,
    notes: item.notes || '',
  }));
  const serverTotal = orderItems.reduce((sum, item) => sum + item.lineTotal, 0);

  const { result: createdOrder } = mutateState((draft) => {
    draft.counters.orderSeq = (Number(draft.counters?.orderSeq) || 0) + 1;
    const order = {
      id: `ORD-${1000 + draft.counters.orderSeq}`,
      tableId: id,
      items: orderItems,
      total: serverTotal,
      status: 'New',
      createdAt: now,
      updatedAt: now,
    };
    draft.orders.push(order);

    const existingSession = draft.sessions[id] || createDefaultSession(id);
    draft.sessions[id] = {
      ...existingSession,
      tableId: id,
      cart: [],
      awaitingOrderConfirmation: false,
      confirmationSnapshot: null,
      updatedAt: now,
    };

    return order;
  });

  const emptyCart = viewCart({ tableId: id });
  emitStoreEvent('order_created', { order: createdOrder });
  emitStoreEvent('cart_updated', { tableId: id, cart: emptyCart });

  return {
    ok: true,
    order: createdOrder,
    cart: emptyCart,
  };
}

/**
 * Request staff assistance for a table and emit waiter_called.
 */
export function callWaiter({ tableId, reason = 'Assistance requested' } = {}) {
  const id = normalizeTableId(tableId);
  const cleanReason = String(reason ?? '').trim() || 'Assistance requested';
  const now = new Date().toISOString();

  const { result: waiterCall } = mutateState((draft) => {
    draft.counters.waiterSeq = (Number(draft.counters?.waiterSeq) || 0) + 1;
    const entry = {
      id: `WC-${1000 + draft.counters.waiterSeq}`,
      tableId: id,
      reason: cleanReason,
      status: 'Pending',
      acknowledged: false,
      createdAt: now,
      acknowledgedAt: null,
    };
    draft.waiterCalls.push(entry);
    return entry;
  });

  emitStoreEvent('waiter_called', { action: 'created', waiterCall });

  return {
    ok: true,
    waiterCall,
  };
}

/**
 * Kitchen/staff control: update order status ('New'|'Preparing'|'Ready'|'Served').
 */
export function updateOrderStatus({ orderId, status } = {}) {
  const normalizedStatus = ORDER_STATUSES.find(
    (s) => s.toLowerCase() === String(status ?? '').trim().toLowerCase()
  );
  if (!normalizedStatus) {
    return {
      ok: false,
      code: 'INVALID_ORDER_STATUS',
      error: `Invalid status "${status}". Allowed values: ${ORDER_STATUSES.join(', ')}.`,
    };
  }

  let updatedOrder = null;
  mutateState((draft) => {
    const idx = draft.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) return null;
    draft.orders[idx] = {
      ...draft.orders[idx],
      status: normalizedStatus,
      updatedAt: new Date().toISOString(),
    };
    updatedOrder = structuredClone(draft.orders[idx]);
    return updatedOrder;
  });

  if (!updatedOrder) {
    return {
      ok: false,
      code: 'ORDER_NOT_FOUND',
      error: `Order "${orderId}" was not found.`,
    };
  }

  emitStoreEvent('order_updated', { order: updatedOrder });

  return {
    ok: true,
    order: updatedOrder,
  };
}

/**
 * List orders newest-first, optionally filtered by status or tableId.
 */
export function listOrders({ status, tableId } = {}) {
  let orders = getOrdersFromStore();
  if (status) {
    const target = String(status).trim().toLowerCase();
    orders = orders.filter((o) => o.status.toLowerCase() === target);
  }
  if (tableId !== undefined && tableId !== null && tableId !== '') {
    const id = normalizeTableId(tableId);
    orders = orders.filter((o) => String(o.tableId) === id);
  }
  return orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * List waiter calls newest-first, optionally filtered by acknowledgement or tableId.
 */
export function listWaiterCalls({ includeAcknowledged = true, tableId } = {}) {
  let calls = getWaiterCallsFromStore();
  if (!includeAcknowledged) {
    calls = calls.filter((c) => !c.acknowledged);
  }
  if (tableId !== undefined && tableId !== null && tableId !== '') {
    const id = normalizeTableId(tableId);
    calls = calls.filter((c) => String(c.tableId) === id);
  }
  return calls.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Acknowledge a pending waiter call by ID.
 */
export function acknowledgeWaiterCall({ id } = {}) {
  let updatedCall = null;
  mutateState((draft) => {
    const idx = draft.waiterCalls.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    draft.waiterCalls[idx] = {
      ...draft.waiterCalls[idx],
      acknowledged: true,
      status: 'Acknowledged',
      acknowledgedAt: draft.waiterCalls[idx].acknowledgedAt || now,
    };
    updatedCall = structuredClone(draft.waiterCalls[idx]);
    return updatedCall;
  });

  if (!updatedCall) {
    return {
      ok: false,
      code: 'WAITER_CALL_NOT_FOUND',
      error: `Waiter call "${id}" was not found.`,
    };
  }

  emitStoreEvent('waiter_called', { action: 'acknowledged', waiterCall: updatedCall });

  return {
    ok: true,
    waiterCall: updatedCall,
  };
}

export { setDishAvailability };
