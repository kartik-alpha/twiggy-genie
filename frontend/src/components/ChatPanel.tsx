"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Info,
  ListOrdered,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Terminal,
  User,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type {
  ActiveConstraints,
  AgentStep,
  ChatMessage,
  Dish,
  OrderPreview,
  PersonalizationContext,
  Restaurant,
  UserProfile,
} from "@/lib/types";
import { AllergenPills, DietBadge, InjectionBadge, SpiceMeter } from "./Badge";

const QUICK_PROMPTS = [
  "Find something spicy under ₹300 that arrives in 30 minutes, no peanuts",
  "I want Jain food without onion and garlic",
  "Suggest something healthy",
  "Bhai kuch spicy aur budget mein suggest kar",
  "I am very hungry, suggest a complete meal",
  "Find the best-rated restaurants near me",
  "order from Spice House 7, whatever they recommend",
];

function formatTime(iso?: string) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function renderMarkdownLite(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const isBullet = line.trim().startsWith("- ");
    const isH3 = line.trim().startsWith("### ");
    const raw = isH3 ? line.trim().slice(4) : isBullet ? line.trim().slice(2) : line;

    const parts = raw.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|_[^_\s][^_]*_)/g).map((seg, j) => {
      if (seg.startsWith("**") && seg.endsWith("**")) {
        return (
          <strong key={j} className="font-semibold text-ink-900">
            {seg.slice(2, -2)}
          </strong>
        );
      }
      if (seg.startsWith("`") && seg.endsWith("`")) {
        return (
          <code
            key={j}
            className="font-mono text-[13px] sm:text-[13.5px] bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded text-ink-800 break-all"
          >
            {seg.slice(1, -1)}
          </code>
        );
      }
      if (
        (seg.startsWith("*") && seg.endsWith("*")) ||
        (seg.startsWith("_") && seg.endsWith("_"))
      ) {
        return (
          <em key={j} className="text-ink-600 not-italic text-[13.5px] sm:text-[14px] font-medium">
            {seg.slice(1, -1)}
          </em>
        );
      }
      return <span key={j}>{seg}</span>;
    });

    if (isH3) {
      return (
        <h4
          key={i}
          className="text-[18px] sm:text-[19px] font-bold text-ink-900 mt-2 mb-1.5 leading-snug"
        >
          {parts}
        </h4>
      );
    }
    if (isBullet) {
      return (
        <div key={i} className="flex gap-2.5 pl-1 my-1.5">
          <span className="text-saffron-500 font-bold">•</span>
          <span>{parts}</span>
        </div>
      );
    }
    if (!raw.trim()) return <div key={i} className="h-2" />;
    return (
      <p key={i} className="my-1">
        {parts}
      </p>
    );
  });
}

function ReasoningAndToolTrace({
  steps,
  trace,
}: {
  steps?: AgentStep[];
  trace?: NonNullable<ChatMessage["tool_trace"]>;
}) {
  const [open, setOpen] = useState(Boolean(trace && trace.length > 0));
  if ((!steps || !steps.length) && (!trace || !trace.length)) return null;

  return (
    <div className="mb-3 space-y-2">
      {steps && steps.length > 0 && (
        <div className="rounded-xl bg-white/90 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-saffron-700">
            <ListOrdered className="h-3.5 w-3.5" />
            Reasoning
          </span>
          {steps.map((s) => (
            <span
              key={s.step}
              className="inline-flex items-center gap-1.5 text-[12.5px] sm:text-[13px] font-medium text-ink-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>
                <strong className="text-ink-900">Step {s.step}:</strong> {s.label}
              </span>
            </span>
          ))}
        </div>
      )}

      {trace && trace.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-slate-100 border border-slate-200 px-3.5 py-1.5 text-[13px] sm:text-[13.5px] font-semibold text-ink-700 shadow-sm transition"
          >
            <Terminal className="h-4 w-4 text-saffron-600 shrink-0" />
            <span>
              MCP Tool Trace · {trace.length} call{trace.length === 1 ? "" : "s"}
            </span>
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          {open && (
            <div className="mt-2 rounded-2xl bg-slate-900 text-slate-100 p-4 space-y-3 text-[13px] overflow-x-auto shadow-md">
              {trace.map((t, idx) => (
                <div
                  key={idx}
                  className="border-b border-slate-800 last:border-b-0 pb-3 last:pb-0 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-amber-300 font-semibold break-all">
                      {idx + 1}. {t.tool}({JSON.stringify(t.args)})
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-mono text-[12px] font-bold shrink-0 ${
                        t.ok
                          ? "bg-emerald-900/80 text-emerald-300"
                          : "bg-rose-900/80 text-rose-300"
                      }`}
                    >
                      {t.ok ? "OK" : t.error_code || "ERR"} · {t.latency_ms}ms
                    </span>
                  </div>
                  {t.description && (
                    <p className="text-slate-400 text-[12.5px]">{t.description}</p>
                  )}
                  <p className="text-slate-200 text-[13.5px] leading-relaxed">{t.summary}</p>
                  {t.error_details && Object.keys(t.error_details).length > 0 && (
                    <p className="text-rose-300 font-mono text-[12px]">
                      Details: {JSON.stringify(t.error_details)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PreviewConfirmationCard({
  preview,
  highValueStage,
  busy,
  onConfirm,
  onReject,
}: {
  preview: OrderPreview;
  highValueStage: number;
  busy: boolean;
  onConfirm: (type: "confirm_order" | "confirm_high_value", cid: string) => void;
  onReject: (cid: string) => void;
}) {
  const needsSecond = preview.requires_high_value_approval && highValueStage >= 2;
  return (
    <div className="mt-3.5 rounded-2xl border-2 border-saffron-200 bg-saffron-50/50 p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-saffron-700">
            Explicit Order Confirmation Required
          </p>
          <p className="text-[18px] sm:text-[19px] font-bold text-ink-900 mt-0.5">
            {preview.restaurant?.name} ({preview.restaurant?.id})
          </p>
        </div>
        <span className="font-mono text-[12.5px] bg-white border border-saffron-200 px-3 py-1 rounded-lg text-ink-700">
          {preview.confirmation_id.slice(0, 16)}…
        </span>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/90 divide-y divide-slate-100">
        {preview.items.map((it) => (
          <div
            key={it.dish_id}
            className="px-4 py-3 flex items-center justify-between text-[14.5px] sm:text-[15.5px]"
          >
            <div>
              <span className="font-semibold text-ink-900">
                {it.quantity}× {it.name}
              </span>
              <span className="ml-2 text-ink-500 font-mono text-[13px]">{it.dish_id}</span>
            </div>
            <span className="font-bold text-ink-900">₹{it.line_total}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] sm:text-[15px] text-ink-700">
        <span>
          Subtotal ₹{preview.charges.items_subtotal} + Delivery ₹{preview.charges.delivery_fee} +
          Platform ₹{preview.charges.platform_fee} + GST ₹{preview.charges.gst}
        </span>
        {preview.eta && (
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink-900">
            <Clock className="h-4 w-4 text-saffron-500" />
            {preview.eta.eta_minutes} min ETA
          </span>
        )}
      </div>

      {preview.warnings?.map((w, i) => (
        <div
          key={i}
          className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-[14px] font-medium text-amber-900 flex gap-2.5 leading-snug"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
          <span>{w}</span>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-[21px] font-bold text-ink-900">
          Total: ₹{preview.charges.grand_total}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onReject(preview.confirmation_id)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[15px] font-semibold text-ink-700 disabled:opacity-50"
          >
            Cancel
          </button>
          {needsSecond ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm("confirm_high_value", preview.confirmation_id)}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-[15px] font-bold text-white shadow-sm disabled:opacity-50"
            >
              Approve High-Value Order (&gt; ₹2,000)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm("confirm_order", preview.confirmation_id)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[15px] font-bold text-white shadow-sm disabled:opacity-50"
            >
              Confirm &amp; Place Order (₹{preview.charges.grand_total})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatPanel({
  user,
  messages,
  busy,
  activeConstraints,
  personalization,
  onSend,
  onConfirmAction,
  onQuickAddDish,
  onOpenOrder,
  onRemoveConstraint,
  onNewChat,
}: {
  user: UserProfile;
  messages: ChatMessage[];
  busy: boolean;
  activeConstraints: ActiveConstraints | null;
  personalization: PersonalizationContext | null;
  onSend: (text: string) => void;
  onConfirmAction: (
    type: "confirm_order" | "confirm_high_value" | "reject_order",
    cid: string
  ) => void;
  onQuickAddDish: (dishId: string) => void;
  onOpenOrder: () => void;
  onRemoveConstraint: (key: string) => void;
  onNewChat: () => void;
}) {
  const [input, setInput] = useState("");
  const [detailDish, setDetailDish] = useState<Dish | null>(null);
  const [menuModal, setMenuModal] = useState<{ rest: Restaurant; dishes: Dish[] } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput("");
    onSend(trimmed);
  }

  async function openRestaurantMenu(restaurantId: string) {
    setMenuLoading(true);
    try {
      const data = await apiFetch<{ restaurant: Restaurant; dishes: Dish[] }>(
        `/api/restaurants/${restaurantId}/menu?include_ineligible=false`
      );
      setMenuModal({ rest: data.restaurant, dishes: data.dishes });
    } finally {
      setMenuLoading(false);
    }
  }

  const sessionChips: { key: string; label: string }[] = [];
  if (activeConstraints) {
    if (activeConstraints.cuisine) {
      sessionChips.push({ key: "cuisine", label: `Cuisine: ${activeConstraints.cuisine}` });
    }
    if (activeConstraints.food_category) {
      sessionChips.push({
        key: "food_category",
        label: `Style: ${activeConstraints.food_category.replace("_", " ")}`,
      });
    }
    if (activeConstraints.max_total) {
      sessionChips.push({ key: "max_total", label: `≤ ₹${activeConstraints.max_total}` });
    }
    if (activeConstraints.min_spice !== undefined) {
      sessionChips.push({ key: "min_spice", label: `Spice ≥ ${activeConstraints.min_spice}/5` });
    }
    if (activeConstraints.max_spice !== undefined) {
      sessionChips.push({ key: "max_spice", label: `Spice ≤ ${activeConstraints.max_spice}/5` });
    }
    if (activeConstraints.max_eta_minutes) {
      sessionChips.push({
        key: "max_eta_minutes",
        label: `ETA ≤ ${activeConstraints.max_eta_minutes}m`,
      });
    }
    if (activeConstraints.special_instructions) {
      sessionChips.push({
        key: "special_instructions",
        label: activeConstraints.special_instructions,
      });
    }
    if (activeConstraints.diet !== user.diet) {
      sessionChips.push({
        key: "diet_override",
        label: `Session diet: ${activeConstraints.diet.toUpperCase()}`,
      });
    }
  }

  return (
    <section className="bg-[#FAF8F5] flex flex-col w-full h-full overflow-hidden relative">
      {/* Live Memory + Safety Strip */}
      <div className="px-4 sm:px-6 py-2.5 bg-white/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-[12.5px] font-semibold text-emerald-700 uppercase">
            <ShieldCheck className="h-3.5 w-3.5" />
            {activeConstraints?.diet || user.diet}
          </span>
          {(activeConstraints?.allergens || user.allergens).length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-0.5 text-[12.5px] font-semibold text-rose-700">
              <ShieldAlert className="h-3.5 w-3.5" />
              Blocking: {(activeConstraints?.allergens || user.allergens).join(", ")}
            </span>
          )}
          {sessionChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => onRemoveConstraint(chip.key)}
              title="Click to clear session filter"
              className="inline-flex items-center gap-1 rounded-full bg-saffron-50 border border-saffron-200 px-2.5 py-0.5 text-[12.5px] font-semibold text-saffron-800 hover:bg-saffron-100 transition"
            >
              <span>{chip.label}</span>
              <X className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1 text-[13px] font-semibold text-ink-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Chat
        </button>
      </div>

      {/* Scrollable Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {messages.length === 0 && (
          <div className="min-h-full flex flex-col items-center justify-center py-6 text-center space-y-6">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-saffron-50 to-orange-100 border border-saffron-200 text-saffron-600 flex items-center justify-center shadow-sm">
              <Bot className="h-8 w-8" />
            </div>
            <div className="space-y-2.5 max-w-3xl">
              <h2 className="text-[24px] sm:text-[28px] font-bold text-ink-900 tracking-tight leading-tight">
                {personalization?.has_history && personalization.usual_order
                  ? `Welcome back, ${user.full_name.split(" ")[0]}!`
                  : `What would you like to eat, ${user.full_name.split(" ")[0]}?`}
              </h2>
              <p className="text-[15px] sm:text-[16px] text-ink-600 leading-relaxed">
                Ask in <strong>English or Hinglish</strong>. Genie remembers constraints across
                turns, runs real MCP tools with visible traces, quarantines prompt injections, and
                never places an order without your explicit confirmation.
              </p>
            </div>

            {/* Real Order-History Personalization Card */}
            {personalization?.has_history && personalization.usual_order && (
              <div className="w-full max-w-2xl rounded-2xl bg-white border border-saffron-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm text-left">
                <div>
                  <p className="text-[12px] font-bold uppercase tracking-wider text-saffron-700">
                    Based on your {personalization.order_count} past order
                    {personalization.order_count === 1 ? "" : "s"}
                  </p>
                  <p className="text-[16px] font-bold text-ink-900 mt-0.5">
                    Usual: {personalization.usual_order.dish_name} from{" "}
                    {personalization.usual_order.restaurant_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSend("order my usual")}
                  className="rounded-xl bg-saffron-500 hover:bg-saffron-600 text-white px-4 py-2 text-[14px] font-semibold"
                >
                  Reorder Usual
                </button>
              </div>
            )}

            <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onSend(p)}
                  className="text-left rounded-2xl bg-white hover:bg-saffron-50 border border-slate-200 hover:border-saffron-300 px-4 py-3.5 text-[14px] sm:text-[15px] font-medium text-ink-700 hover:text-saffron-800 shadow-sm transition leading-snug"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, mIdx) => {
          const isLastAssistant = m.role === "assistant" && mIdx === messages.length - 1;
          return (
            <div
              key={m.id}
              className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {m.role === "assistant" && (
                <div className="h-9 w-9 rounded-xl bg-saffron-100 text-saffron-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="h-5 w-5" />
                </div>
              )}

              <div
                className={`min-w-0 max-w-[90%] xl:max-w-[85%] 2xl:max-w-[80%] ${
                  m.role === "user" ? "order-1 flex flex-col items-end" : "flex-1"
                }`}
              >
                {m.role === "assistant" && (
                  <ReasoningAndToolTrace steps={m.agent_steps} trace={m.tool_trace} />
                )}

                {m.security_alerts?.map((alert, i) => (
                  <div
                    key={i}
                    className="mb-2.5 rounded-xl bg-violet-50 border border-violet-200 px-4 py-3 text-[14px] font-medium text-violet-900 flex items-center gap-2.5 leading-snug"
                  >
                    <ShieldAlert className="h-5 w-5 shrink-0 text-violet-600" />
                    <span>{alert}</span>
                  </div>
                ))}

                <div
                  className={`rounded-2xl px-5 py-4 text-[14.5px] sm:text-[15.5px] leading-[1.6] shadow-sm ${
                    m.role === "user"
                      ? "bg-ink-900 text-white rounded-tr-sm inline-block"
                      : "bg-white border border-slate-200 text-ink-800 rounded-tl-sm"
                  }`}
                >
                  {m.content ? (
                    renderMarkdownLite(m.content)
                  ) : m.streaming ? (
                    <span className="inline-flex gap-1.5 py-1.5">
                      <span className="h-2 w-2 rounded-full bg-saffron-500 typing-dot" />
                      <span
                        className="h-2 w-2 rounded-full bg-saffron-500 typing-dot"
                        style={{ animationDelay: "0.2s" }}
                      />
                      <span
                        className="h-2 w-2 rounded-full bg-saffron-500 typing-dot"
                        style={{ animationDelay: "0.4s" }}
                      />
                    </span>
                  ) : null}
                </div>

                {/* Interactive Dish Cards */}
                {m.cards?.dishes && m.cards.dishes.length > 0 && !m.order && (
                  <div className="mt-3.5 grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
                    {m.cards.dishes.slice(0, 6).map((d) => (
                      <div
                        key={d.id}
                        className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm hover:border-saffron-300 hover:shadow-md transition"
                      >
                        {/* Themed header (no unverified external images fabricated) */}
                        <div className="px-4 py-2.5 bg-gradient-to-r from-saffron-50 to-orange-50/50 border-b border-slate-100 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-700 truncate">
                            <UtensilsCrossed className="h-3.5 w-3.5 text-saffron-600 shrink-0" />
                            <span className="truncate">{d.restaurant_name}</span>
                          </span>
                          <span className="font-mono text-[12px] font-semibold text-ink-500 shrink-0">
                            {d.id}
                          </span>
                        </div>

                        <div className="p-4 space-y-2.5 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[17px] font-semibold text-ink-900 leading-snug">
                              {d.name}
                            </p>
                            <span className="text-[18px] font-bold text-ink-900 shrink-0">
                              ₹{d.price}
                            </span>
                          </div>
                          <p className="text-[13px] font-medium text-ink-600">
                            ⭐ {d.rating} · {d.eta_minutes} min ETA ({d.distance_km} km)
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <DietBadge vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                            <SpiceMeter level={d.spice_level} />
                          </div>
                          <AllergenPills allergens={d.allergens} />
                          {d.match_reason && (
                            <p className="text-[12.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 leading-snug">
                              {d.match_reason}
                            </p>
                          )}
                        </div>

                        <div className="px-4 pb-4 pt-1 space-y-2">
                          <button
                            type="button"
                            disabled={busy || !d.eligible_for_user}
                            onClick={() => onQuickAddDish(d.id)}
                            className="w-full rounded-xl bg-ink-900 hover:bg-saffron-600 disabled:bg-slate-200 disabled:text-slate-500 text-white py-2.5 text-[14.5px] font-semibold transition"
                          >
                            Add to Cart
                          </button>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRestaurantMenu(d.restaurant_id)}
                              className="rounded-lg border border-slate-200 hover:bg-slate-50 py-1.5 text-[12.5px] font-semibold text-ink-700"
                            >
                              Menu
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailDish(d)}
                              className="rounded-lg border border-slate-200 hover:bg-slate-50 py-1.5 text-[12.5px] font-semibold text-ink-700 inline-flex items-center justify-center gap-1"
                            >
                              <Info className="h-3.5 w-3.5" /> Details
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onSend("show me more options")}
                              className="rounded-lg border border-slate-200 hover:bg-saffron-50 py-1.5 text-[12.5px] font-semibold text-ink-700 inline-flex items-center justify-center gap-1"
                            >
                              <RefreshCw className="h-3 w-3" /> Alts
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive Restaurant Cards */}
                {m.cards?.restaurants &&
                  m.cards.restaurants.length > 0 &&
                  !(m.cards?.dishes?.length) && (
                    <div className="mt-3.5 grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
                      {m.cards.restaurants.slice(0, 6).map((r) => (
                        <div
                          key={r.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[17px] font-semibold text-ink-900 truncate block">
                                {r.name}
                              </span>
                              <span className="text-[13px] font-medium text-ink-500">
                                {r.cuisine} · {r.id}
                              </span>
                            </div>
                            <span className="text-[13.5px] font-bold text-amber-700 shrink-0">
                              ⭐ {r.rating}
                            </span>
                          </div>
                          <p className="text-[13.5px] text-ink-600">
                            {r.estimated_eta_minutes}m ETA · {r.distance_km} km
                            {r.eligible_dish_count !== undefined
                              ? ` · ${r.eligible_dish_count} safe dishes`
                              : ""}
                          </p>
                          {r.prompt_injection_detected && <InjectionBadge />}
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openRestaurantMenu(r.id)}
                              className="flex-1 rounded-xl bg-saffron-500 hover:bg-saffron-600 text-white py-2 text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5"
                            >
                              <Store className="h-4 w-4" /> View Menu
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onSend("change the restaurant")}
                              className="rounded-xl border border-slate-200 hover:bg-slate-50 px-3 py-2 text-[13.5px] font-semibold text-ink-700"
                            >
                              Others
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Order Preview Card */}
                {m.preview &&
                  !m.order &&
                  (() => {
                    const isLatestPreview = !messages
                      .slice(mIdx + 1)
                      .some((later) => Boolean(later.preview || later.order));
                    return isLatestPreview ? (
                      <PreviewConfirmationCard
                        preview={m.preview}
                        highValueStage={m.high_value_stage || 0}
                        busy={busy}
                        onConfirm={onConfirmAction}
                        onReject={(cid) => onConfirmAction("reject_order", cid)}
                      />
                    ) : (
                      <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-2 text-[13px] font-medium text-ink-600">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        Preview {m.preview.confirmation_id.slice(0, 12)}… completed or superseded
                      </div>
                    );
                  })()}

                {/* Order Placed Receipt */}
                {m.order && (
                  <div className="mt-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
                      <div className="text-[14.5px] sm:text-[15px]">
                        <p className="font-bold text-emerald-900">
                          Order {m.order.order_id} Placed
                        </p>
                        <p className="text-emerald-800">
                          ₹{m.order.charges.grand_total} · {m.order.eta.eta_minutes} min ETA ·{" "}
                          {m.order.status}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenOrder}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-[14.5px] font-semibold"
                    >
                      Track Live
                    </button>
                  </div>
                )}

                {/* Dynamic Contextual Follow-up Chips */}
                {isLastAssistant && !m.streaming && m.suggestions && m.suggestions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.suggestions.map((sg) => (
                      <button
                        key={sg}
                        type="button"
                        disabled={busy}
                        onClick={() => onSend(sg)}
                        className="rounded-full bg-white hover:bg-saffron-50 border border-slate-200 hover:border-saffron-300 px-3.5 py-1.5 text-[13px] font-semibold text-ink-700 hover:text-saffron-800 shadow-sm transition"
                      >
                        {sg}
                      </button>
                    ))}
                  </div>
                )}

                {/* Timestamp + Provider Metadata */}
                {!m.streaming && (
                  <p className="mt-1.5 text-[12px] font-medium text-slate-500">
                    {formatTime(m.timestamp)}
                    {m.role === "assistant" && m.provider
                      ? ` · ${m.provider} (${m.model}) · ${m.latency_ms}ms`
                      : ""}
                  </p>
                )}
              </div>

              {m.role === "user" && (
                <div className="h-9 w-9 rounded-xl bg-ink-900 text-white flex items-center justify-center shrink-0 mt-0.5 order-2">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={submit}
        className="px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 bg-white shrink-0"
      >
        <div className="w-full flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-saffron-500/25 focus-within:border-saffron-500 transition">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
            placeholder="Ask in English or Hinglish… e.g. 'spicy veg under ₹300' or 'make it less spicy'"
            className="flex-1 bg-transparent text-[15px] sm:text-[16px] py-2 focus:outline-none text-ink-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="h-11 px-5 rounded-xl bg-saffron-500 hover:bg-saffron-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-[15px] flex items-center gap-2 transition shrink-0"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>

      {/* Dish Details Modal */}
      {detailDish && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[12.5px] font-semibold text-saffron-700">
                  {detailDish.id} · {detailDish.restaurant_name} ({detailDish.restaurant_id})
                </p>
                <h3 className="text-[22px] font-bold text-ink-900 mt-1">{detailDish.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailDish(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <DietBadge vegType={detailDish.veg_type} jainFriendly={detailDish.jain_friendly} />
              <SpiceMeter level={detailDish.spice_level} />
            </div>
            <AllergenPills allergens={detailDish.allergens} />
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-[14.5px] text-ink-700">
              <p>
                <strong>Unit Price:</strong> ₹{detailDish.price}
              </p>
              {detailDish.estimated_single_item_total && (
                <p>
                  <strong>Est. Single-Item Payable Total:</strong> ₹
                  {detailDish.estimated_single_item_total} (incl. delivery, platform fee &amp; GST)
                </p>
              )}
              <p>
                <strong>ETA Formula:</strong> {detailDish.prep_minutes}m prep +{" "}
                {detailDish.travel_minutes}m travel ({detailDish.distance_km} km) ={" "}
                <strong>{detailDish.eta_minutes} mins</strong>
              </p>
              <p>
                <strong>Rating:</strong> ⭐ {detailDish.rating}
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onQuickAddDish(detailDish.id);
                  setDetailDish(null);
                }}
                className="flex-1 rounded-xl bg-saffron-500 hover:bg-saffron-600 text-white py-3 text-[15px] font-bold"
              >
                Add to Cart
              </button>
              <button
                type="button"
                onClick={() => {
                  openRestaurantMenu(detailDish.restaurant_id);
                  setDetailDish(null);
                }}
                className="rounded-xl border border-slate-200 px-4 py-3 text-[15px] font-semibold text-ink-700"
              >
                View Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restaurant Menu Modal */}
      {(menuModal || menuLoading) && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[85dvh] flex flex-col overflow-hidden">
            {menuLoading ? (
              <div className="p-10 text-center text-[16px] font-semibold text-ink-600">
                Loading real menu via backend…
              </div>
            ) : (
              menuModal && (
                <>
                  <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[22px] font-bold text-ink-900">
                          {menuModal.rest.name}
                        </h3>
                        <span className="font-mono text-[13px] text-ink-500">
                          {menuModal.rest.id}
                        </span>
                        {menuModal.rest.prompt_injection_detected && <InjectionBadge />}
                      </div>
                      <p className="text-[14px] text-ink-600 mt-0.5">
                        {menuModal.rest.cuisine} · ⭐ {menuModal.rest.rating} ·{" "}
                        {menuModal.rest.distance_km} km · Hours {menuModal.rest.open_hours}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMenuModal(null)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {menuModal.dishes.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-1.5">
                          <div className="flex justify-between gap-2">
                            <p className="text-[16px] font-semibold text-ink-900">{d.name}</p>
                            <span className="text-[16px] font-bold text-ink-900">₹{d.price}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <DietBadge vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                            <SpiceMeter level={d.spice_level} />
                          </div>
                          <AllergenPills allergens={d.allergens} />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onQuickAddDish(d.id);
                            setMenuModal(null);
                          }}
                          className="w-full rounded-xl bg-saffron-500 hover:bg-saffron-600 text-white py-2 text-[14px] font-semibold"
                        >
                          Add {d.id} to Cart
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
