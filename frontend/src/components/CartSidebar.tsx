"use client";

import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  ShieldAlert,
} from "lucide-react";
import type { CartState } from "@/lib/types";
import { DietBadge } from "./Badge";

export function CartSidebar({
  cart,
  busy,
  onUpdateQty,
  onRemove,
  onClear,
  onPreviewInChat,
}: {
  cart: CartState | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onRemove: (dishId: string) => void;
  onClear: () => void;
  onPreviewInChat: () => void;
}) {
  const hasItems = Boolean(cart && cart.items.length > 0);

  return (
    <aside className="bg-white flex flex-col w-full h-full overflow-hidden">
      <div className="min-h-[72px] px-5 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-saffron-50 text-saffron-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-bold text-ink-900 leading-tight">Live Cart</h2>
              {hasItems && (
                <span className="rounded-full bg-saffron-100 text-saffron-700 text-[12.5px] font-bold px-2.5 py-0.5 leading-none">
                  {cart?.item_count}
                </span>
              )}
            </div>
            <p className="text-[13px] font-medium text-ink-500 mt-0.5">Synced with backend</p>
          </div>
        </div>
        {hasItems && (
          <button
            type="button"
            disabled={busy}
            onClick={onClear}
            className="text-[14px] font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
          >
            Clear
          </button>
        )}
      </div>

      {!hasItems ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-ink-500">
          <div className="h-16 w-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
            <ShoppingBag className="h-7 w-7 text-slate-400" />
          </div>
          <p className="text-[18px] font-bold text-ink-800">Your cart is empty</p>
          <p className="text-[14px] sm:text-[15px] mt-2 leading-relaxed max-w-[26ch]">
            Ask Genie for a meal or browse Explore. Every cart item is strictly guarded by the
            backend.
          </p>
        </div>
      ) : (
        <>
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-100 shrink-0">
            <p className="text-[16px] font-bold text-ink-900 truncate">{cart?.restaurant?.name}</p>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-[13.5px] font-medium text-ink-500">
              <span>{cart?.restaurant?.cuisine}</span>
              {cart?.eta && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-ink-700 font-semibold">
                    <Clock className="h-4 w-4 text-saffron-500" />
                    {cart.eta.eta_minutes} min ({cart.eta.distance_km} km)
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {cart?.issues.map((iss, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-[13.5px] font-medium text-rose-700 flex gap-2 leading-snug"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{iss.message}</span>
              </div>
            ))}

            {cart?.items.map((it) => (
              <div
                key={it.dish_id}
                className="rounded-xl border border-slate-200/90 bg-white p-3.5 flex flex-col gap-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-semibold text-ink-900 leading-snug">
                      {it.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <DietBadge vegType={it.veg_type} jainFriendly={it.jain_friendly} />
                      <span className="text-[12.5px] text-ink-500 font-mono">{it.dish_id}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemove(it.dish_id)}
                    className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition"
                    aria-label={`Remove ${it.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(it.dish_id, it.quantity - 1)}
                      className="px-3 py-1.5 hover:bg-slate-200/70 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="px-3.5 text-[15px] font-bold text-ink-900">{it.quantity}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUpdateQty(it.dish_id, it.quantity + 1)}
                      className="px-3 py-1.5 hover:bg-slate-200/70 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="text-[16px] font-bold text-ink-900">₹{it.line_total}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Pricing Summary */}
          <div className="p-5 border-t border-slate-200 bg-slate-50/80 space-y-3 shrink-0">
            {cart?.budget.budget_exceeded && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-[13px] font-medium text-amber-800 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Exceeds your ₹{cart.budget.user_default_budget} budget by ₹
                  {cart.budget.overage_inr}.
                </span>
              </div>
            )}
            {cart?.requires_high_value_approval && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-[13px] font-semibold text-rose-800 flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Above ₹2,000: Dual explicit approval required before placing.</span>
              </div>
            )}

            <div className="space-y-2 text-[15px] text-ink-700">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold">₹{cart?.charges.items_subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span className="font-semibold">₹{cart?.charges.delivery_fee}</span>
              </div>
              <div className="flex justify-between">
                <span>Platform Fee</span>
                <span className="font-semibold">₹{cart?.charges.platform_fee}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span className="font-semibold">₹{cart?.charges.gst}</span>
              </div>
              <div className="flex justify-between pt-2.5 border-t border-slate-200 text-[18px] font-bold text-ink-900">
                <span>Grand Total</span>
                <span>₹{cart?.charges.grand_total}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || (cart?.issues.length || 0) > 0}
              onClick={onPreviewInChat}
              className="w-full min-h-[48px] py-2.5 px-3 rounded-xl bg-saffron-500 hover:bg-saffron-600 disabled:opacity-50 text-white font-semibold text-[15px] shadow-md shadow-orange-500/20 transition leading-snug"
            >
              Generate Order Preview &amp; Confirm
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
