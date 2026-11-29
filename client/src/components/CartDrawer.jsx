import React from 'react';
import {
  ShoppingBag,
  ChevronUp,
  ChevronDown,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  ChefHat,
  Clock,
  Utensils,
  X,
} from 'lucide-react';
import { VegMarker } from './DietBadges.jsx';
import DishImage from './DishImage.jsx';
import { formatDishNames, formatElapsedTime } from '../utils/localize.js';

const ORDER_STEPS = ['New', 'Preparing', 'Ready', 'Served'];

export function OrderStatusTracker({ orders = [], activeLang = 'en' }) {
  if (!orders || orders.length === 0) return null;

  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const currentIdx = Math.max(
          0,
          ORDER_STEPS.findIndex(
            (step) => step.toLowerCase() === String(order.status || 'New').toLowerCase()
          )
        );
        const isServed = currentIdx === ORDER_STEPS.length - 1;

        return (
          <div
            key={order.id}
            className="rounded-2xl border-2 border-[#D97706]/45 bg-[#FFFDF9] p-4 shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E1612] text-[#FBBF24]">
                  {isServed ? (
                    <Utensils className="h-4 w-4" />
                  ) : (
                    <ChefHat className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-[#1E1612]">
                      Order {order.id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        order.status === 'Ready'
                          ? 'bg-[#15803D] text-white'
                          : order.status === 'Served'
                            ? 'bg-[#1E1612] text-[#FAF5EE]'
                            : order.status === 'Preparing'
                              ? 'bg-[#D97706] text-[#1E1612]'
                              : 'bg-[#C2410C] text-white'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                  <p className="flex items-center gap-1 text-xs text-[#6B574B]">
                    <Clock className="h-3 w-3" />
                    Placed {formatElapsedTime(order.createdAt)} · ₹{order.total}
                  </p>
                </div>
              </div>
            </div>

            {/* 4-step live tracker */}
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {ORDER_STEPS.map((step, idx) => {
                const reached = idx <= currentIdx;
                const active = idx === currentIdx;
                return (
                  <div key={step} className="flex flex-col items-center">
                    <div
                      className={`h-2 w-full rounded-full transition-all ${
                        reached
                          ? step === 'Ready' || step === 'Served'
                            ? 'bg-[#15803D]'
                            : 'bg-[#D97706]'
                          : 'bg-[#E5DACB]'
                      } ${active ? 'ring-2 ring-[#D97706]/40' : ''}`}
                    />
                    <span
                      className={`mt-1.5 text-[11px] font-bold ${
                        active
                          ? 'text-[#1E1612]'
                          : reached
                            ? 'text-[#15803D]'
                            : 'text-[#8A7668]'
                      }`}
                    >
                      {step}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#1E1612]/10 pt-2.5 text-xs text-[#4A3B32]">
              {(order.items || []).map((item) => {
                const { transliteration } = formatDishNames(item, activeLang);
                return (
                  <span
                    key={`${order.id}-${item.dishId}`}
                    className="rounded-lg bg-[#F3E9DA] px-2 py-1 font-semibold"
                  >
                    {item.quantity}× {transliteration}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmOrderModal({
  snapshot,
  activeLang = 'en',
  menuById = null,
  submitting = false,
  error = '',
  onConfirm,
  onCancel,
}) {
  if (!snapshot) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1612]/75 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm your order"
      onClick={onCancel}
    >
      <div
        className="animate-sheet-up max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-2 border-[#D97706]/45 bg-[#FAF5EE] text-[#1E1612] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#1E1612] px-5 py-4 text-[#FAF5EE]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#FBBF24]">
              Table {snapshot.tableId} · Kitchen Review
            </p>
            <h2 className="font-display text-xl font-bold">Confirm Your Order</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel order confirmation"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="divide-y divide-[#1E1612]/10 rounded-2xl border border-[#1E1612]/15 bg-white">
            {(snapshot.items || []).map((item) => {
              const { regionalScript, transliteration } = formatDishNames(item, activeLang);
              const imgSrc = item.image || menuById?.get(item.dishId)?.image;
              return (
                <div
                  key={`${item.dishId}-${item.notes || ''}`}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <DishImage
                    src={imgSrc}
                    alt={transliteration}
                    wrapperClassName="h-12 w-12 shrink-0 rounded-xl border border-[#1E1612]/10"
                    className="h-12 w-12 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <VegMarker diet={item.diet} size="sm" />
                      <span className="font-bold text-[#1E1612]">
                        {item.quantity} × {transliteration}
                      </span>
                    </div>
                    {regionalScript && (
                      <p className="pl-6 text-xs font-medium text-[#6B574B]">
                        {regionalScript}
                      </p>
                    )}
                    <p className="pl-6 text-xs text-[#6B574B]">₹{item.unitPrice} each</p>
                  </div>
                  <span className="text-base font-extrabold tabular-nums text-[#1E1612]">
                    ₹{item.lineTotal}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[#1E1612] px-4 py-3.5 text-[#FAF5EE]">
            <div>
              <p className="text-xs text-[#E7D8C9]">Server-Verified Total</p>
              <p className="text-sm font-semibold">{snapshot.itemCount} item(s)</p>
            </div>
            <span className="text-2xl font-extrabold tabular-nums text-[#FBBF24]">
              ₹{snapshot.total}
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-[#B91C1C]/40 bg-[#B91C1C]/10 px-3.5 py-2.5 text-sm font-semibold text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-12 flex-1 rounded-2xl border-2 border-[#1E1612]/20 bg-white px-4 text-base font-bold text-[#1E1612] hover:bg-[#F3E9DA] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirm}
              className="inline-flex min-h-13 flex-[1.6] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-5 py-3 text-base font-extrabold text-white shadow-lg hover:bg-[#166534] disabled:opacity-60"
            >
              <CheckCircle2 className="h-5 w-5" />
              {submitting ? 'Sending to Kitchen…' : `Confirm Order · ₹${snapshot.total}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CartBarAndDrawer({
  cart,
  activeLang = 'en',
  menuById = null,
  drawerOpen = false,
  onToggleDrawer,
  onUpdateQty,
  onRemoveItem,
  onReviewOrder,
  busyDishId = null,
  reviewLoading = false,
}) {
  const items = cart?.items || [];
  const itemCount = cart?.itemCount || 0;
  const total = cart?.total || 0;

  return (
    <>
      {drawerOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#1E1612]/55 backdrop-blur-xs"
          onClick={() => onToggleDrawer(false)}
          aria-hidden="true"
        />
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-4xl px-3 pb-3">
        {drawerOpen && (
          <div className="animate-sheet-up mb-2 max-h-[60vh] overflow-y-auto rounded-3xl border-2 border-[#D97706]/35 bg-[#FAF5EE] p-4 text-[#1E1612] shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[#1E1612]/10 pb-2.5">
              <div>
                <h3 className="font-display text-lg font-bold">Your Table Cart</h3>
                <p className="text-xs text-[#6B574B]">
                  Prices & totals verified live by server
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleDrawer(false)}
                aria-label="Collapse cart drawer"
                className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E9DA] text-[#1E1612] hover:bg-[#E7D8C9]"
              >
                <ChevronDown className="h-5 w-5" />
              </button>
            </div>

            {items.length === 0 ? (
              <p className="py-6 text-center text-sm font-medium text-[#6B574B]">
                Your cart is empty. Ask the assistant or browse the Visual Menu to add dishes.
              </p>
            ) : (
              <div className="space-y-2.5">
                {items.map((item) => {
                  const { regionalScript, transliteration } = formatDishNames(
                    item,
                    activeLang
                  );
                  const isBusy = busyDishId === item.dishId;
                  const imgSrc = item.image || menuById?.get(item.dishId)?.image;
                  return (
                    <div
                      key={`${item.dishId}-${item.notes || ''}`}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#1E1612]/10 bg-white p-3"
                    >
                      <DishImage
                        src={imgSrc}
                        alt={transliteration}
                        wrapperClassName="h-12 w-12 shrink-0 rounded-xl border border-[#1E1612]/10"
                        className="h-12 w-12 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <VegMarker diet={item.diet} size="sm" />
                          <span className="truncate font-bold text-[#1E1612]">
                            {transliteration}
                          </span>
                        </div>
                        {regionalScript && (
                          <p className="truncate pl-6 text-xs text-[#6B574B]">
                            {regionalScript}
                          </p>
                        )}
                        <p className="pl-6 text-xs font-semibold text-[#4A3B32]">
                          ₹{item.unitPrice} × {item.quantity} ={' '}
                          <span className="text-[#1E1612]">₹{item.lineTotal}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                          aria-label={`Decrease ${transliteration} quantity`}
                          className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#1E1612]/15 bg-[#F3E9DA] text-[#1E1612] hover:bg-[#E7D8C9] disabled:opacity-50"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-7 text-center text-sm font-extrabold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                          aria-label={`Increase ${transliteration} quantity`}
                          className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#1E1612] text-[#FBBF24] hover:bg-[#2E221C] disabled:opacity-50"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRemoveItem(item.dishId)}
                          aria-label={`Remove ${transliteration}`}
                          className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#B91C1C]/20 bg-[#B91C1C]/10 text-[#B91C1C] hover:bg-[#B91C1C]/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Persistent Bottom Cart Bar */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#D97706]/45 bg-[#1E1612] p-2 text-[#FAF5EE] shadow-2xl">
          <button
            type="button"
            onClick={() => onToggleDrawer(!drawerOpen)}
            className="flex min-h-12 flex-1 items-center gap-3 rounded-xl px-3 py-1.5 text-left transition hover:bg-white/5"
          >
            <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D97706] text-[#1E1612]">
              <ShoppingBag className="h-5 w-5" />
              {itemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#15803D] px-1 text-[11px] font-extrabold text-white">
                  {itemCount}
                </span>
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-extrabold">
                <span>
                  {itemCount > 0 ? `${itemCount} item${itemCount > 1 ? 's' : ''}` : 'Cart empty'}
                </span>
                {itemCount > 0 && (
                  <span className="text-[#FBBF24] tabular-nums">· ₹{total}</span>
                )}
              </div>
              <p className="flex items-center gap-1 text-xs text-[#D7C4B2]">
                {drawerOpen ? 'Tap to collapse' : 'Tap to edit items'}
                {drawerOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={itemCount === 0 || reviewLoading}
            onClick={onReviewOrder}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 py-2.5 text-sm font-extrabold text-white shadow transition hover:bg-[#166534] disabled:cursor-not-allowed disabled:bg-[#3A2D26] disabled:text-[#9E8B7B]"
          >
            {reviewLoading ? 'Checking…' : 'Review & Place Order'}
          </button>
        </div>
      </div>
    </>
  );
}
