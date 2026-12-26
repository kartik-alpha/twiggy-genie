"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, FastForward, Package, RefreshCw, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Order } from "@/lib/types";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export function OrdersPanel() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadOrders() {
    setError(null);
    try {
      const res = await apiFetch<{ orders: Order[] }>("/api/orders");
      setOrders(res.orders);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load orders");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
    const timer = setInterval(loadOrders, 8000);
    return () => clearInterval(timer);
  }, []);

  async function cancelOrder(oid: string) {
    setBusyId(oid);
    setError(null);
    try {
      await apiFetch(`/api/orders/${oid}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user from Orders page" }),
      });
      await loadOrders();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel order");
    } finally {
      setBusyId(null);
    }
  }

  async function advanceOrder(oid: string) {
    setBusyId(oid);
    setError(null);
    try {
      await apiFetch(`/api/orders/${oid}/advance`, { method: "POST" });
      await loadOrders();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not advance order");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="w-full h-full overflow-y-auto bg-[#FAF8F5] p-5 sm:p-6 lg:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] sm:text-[24px] font-bold text-ink-900 leading-tight">
            Orders &amp; Live Tracking
          </h2>
          <p className="text-[14px] sm:text-[15px] text-ink-600 mt-1">
            Auto-advances via backend simulator (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY →
            DELIVERED).
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[14.5px] font-semibold text-ink-700 hover:bg-slate-50 shadow-sm"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="py-16 text-center text-ink-500">
          <Package className="h-12 w-12 mx-auto text-slate-300 mb-3" />
          <p className="text-[19px] font-bold text-ink-700">No orders yet</p>
          <p className="text-[15px] mt-1.5">Ask Genie to find a meal and confirm the preview.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const curIdx = STEPS.indexOf(o.status);
            const isCancelled = o.status === "CANCELLED";
            return (
              <div
                key={o.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-[18px] sm:text-[19px] font-bold text-ink-900">
                        {o.order_id}
                      </span>
                      <span
                        className={`rounded-full px-3 py-0.5 text-[12.5px] sm:text-[13px] font-bold ${
                          isCancelled
                            ? "bg-rose-100 text-rose-700"
                            : o.status === "DELIVERED"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-saffron-100 text-saffron-700"
                        }`}
                      >
                        {o.status}
                      </span>
                      {o.high_value_confirmed && (
                        <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[12px] font-semibold text-indigo-700">
                          &gt;₹2,000 Dual-Approved
                        </span>
                      )}
                    </div>
                    <p className="text-[15px] text-ink-600">
                      <strong className="text-ink-900">{o.restaurant_name}</strong> · ₹
                      {o.charges.grand_total} · ETA {o.eta.eta_minutes}m ({o.eta.distance_km} km)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!isCancelled && o.status !== "DELIVERED" && (
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => advanceOrder(o.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-ink-900 hover:bg-ink-800 disabled:opacity-50 text-white px-4 py-2 text-[14.5px] font-semibold"
                      >
                        <FastForward className="h-4 w-4" /> Step Status
                      </button>
                    )}
                    {o.cancellable && (
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        onClick={() => cancelOrder(o.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 px-4 py-2 text-[14.5px] font-semibold"
                      >
                        <XCircle className="h-4 w-4" /> Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Stepper (5 lifecycle stages cleanly readable at >=12px) */}
                {!isCancelled && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {STEPS.map((st, idx) => {
                      const done = idx <= curIdx;
                      return (
                        <div key={st} className="space-y-1.5 min-w-0">
                          <div
                            className={`h-2 rounded-full transition ${
                              done ? "bg-emerald-500" : "bg-slate-200"
                            }`}
                          />
                          <p
                            className={`text-[12px] sm:text-[12.5px] font-semibold leading-tight break-words ${
                              done ? "text-emerald-700" : "text-slate-500"
                            }`}
                          >
                            {st}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-slate-50 p-4 space-y-2 border border-slate-100">
                    <p className="text-[16px] font-bold text-ink-900">Items</p>
                    {o.items.map((it) => (
                      <div
                        key={it.dish_id}
                        className="flex justify-between gap-2 text-[15px] text-ink-700"
                      >
                        <span>
                          {it.quantity}× {it.name}
                        </span>
                        <span className="font-bold text-ink-900 shrink-0">₹{it.line_total}</span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 space-y-2 border border-slate-100">
                    <p className="text-[16px] font-bold text-ink-900">Status Timeline</p>
                    {o.timeline.map((ev, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 text-[14px] text-ink-600 leading-snug"
                      >
                        {ev.status === "CANCELLED" ? (
                          <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                        ) : ev.status === "DELIVERED" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : (
                          <Clock className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          <strong className="text-ink-900">{ev.status}:</strong> {ev.note}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
