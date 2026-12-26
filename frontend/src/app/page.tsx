"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Compass,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserCog,
  X,
} from "lucide-react";
import { AuthView } from "@/components/AuthView";
import { CartSidebar } from "@/components/CartSidebar";
import { ChatPanel } from "@/components/ChatPanel";
import { ExplorePanel } from "@/components/ExplorePanel";
import { OrdersPanel } from "@/components/OrdersPanel";
import { ProfilePanel } from "@/components/ProfilePanel";
import { apiFetch, getStoredToken, setStoredToken, streamGenieChat } from "@/lib/api";
import type {
  ActiveConstraints,
  AgentStep,
  CartState,
  ChatMessage,
  Dish,
  Order,
  OrderPreview,
  PersonalizationContext,
  Restaurant,
  ToolTraceEntry,
  UserProfile,
} from "@/lib/types";

type Tab = "chat" | "explore" | "orders" | "profile";

const NAV_ITEMS: { id: Tab; label: string; subtitle: string; icon: typeof MessageSquareText }[] = [
  { id: "chat", label: "Genie Chat", subtitle: "AI ordering & traces", icon: MessageSquareText },
  { id: "explore", label: "Explore", subtitle: "120 restaurants", icon: Compass },
  { id: "orders", label: "Orders", subtitle: "Live tracking", icon: Package },
  { id: "profile", label: "Profile & MCP", subtitle: "Safety & tokens", icon: UserCog },
];

const ORDER_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>("chat");
  const [cart, setCart] = useState<CartState | null>(null);
  const [latestOrder, setLatestOrder] = useState<Order | null>(null);
  const [cartBusy, setCartBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Chat state
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [activeConstraints, setActiveConstraints] = useState<ActiveConstraints | null>(null);
  const [personalization, setPersonalization] = useState<PersonalizationContext | null>(null);

  const showToast = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshCart = useCallback(async (tok?: string) => {
    try {
      const c = await apiFetch<CartState>("/api/cart", {}, tok);
      setCart(c);
    } catch {
      // ignore if signed out
    }
  }, []);

  const refreshLatestOrder = useCallback(async (tok?: string) => {
    try {
      const [ordRes, ctxRes] = await Promise.all([
        apiFetch<{ orders: Order[] }>("/api/orders", {}, tok),
        apiFetch<PersonalizationContext>("/api/agent/context", {}, tok),
      ]);
      setLatestOrder(ordRes.orders[0] || null);
      setPersonalization(ctxRes);
    } catch {
      // ignore if signed out
    }
  }, []);

  useEffect(() => {
    const saved = getStoredToken();
    if (!saved) {
      setBooting(false);
      return;
    }
    apiFetch<UserProfile>("/api/profile", {}, saved)
      .then((u) => {
        setToken(saved);
        setUser(u);
        return Promise.all([refreshCart(saved), refreshLatestOrder(saved)]);
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setBooting(false));
  }, [refreshCart, refreshLatestOrder]);

  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => refreshLatestOrder(token), 12000);
    return () => clearInterval(timer);
  }, [token, refreshLatestOrder]);

  function handleAuthenticated(newToken: string, newUser: UserProfile) {
    setToken(newToken);
    setUser(newUser);
    setMessages([]);
    setConvId(null);
    setLatestOrder(null);
    setActiveConstraints(null);
    setPersonalization(null);
    setTab("chat");
    refreshCart(newToken);
    refreshLatestOrder(newToken);
  }

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setCart(null);
    setLatestOrder(null);
    setMessages([]);
    setConvId(null);
    setMobileNavOpen(false);
    setMobileCartOpen(false);
  }

  async function handleAddToCart(dishId: string) {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({
          dish_id: dishId,
          quantity: 1,
          replace_cart_if_different_restaurant: false,
        }),
      });
      setCart(updated);
      showToast("ok", `Added ${dishId} to your cart.`);
    } catch (e) {
      showToast("err", e instanceof Error ? e.message : "Guardrail blocked this item.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleUpdateQty(dishId: string, qty: number) {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>(`/api/cart/items/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity: Math.max(0, qty) }),
      });
      setCart(updated);
    } catch (e) {
      showToast("err", e instanceof Error ? e.message : "Could not update cart.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleRemoveItem(dishId: string) {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>(`/api/cart/items/${dishId}`, {
        method: "DELETE",
      });
      setCart(updated);
    } catch (e) {
      showToast("err", e instanceof Error ? e.message : "Could not remove item.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleClearCart() {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>("/api/cart", { method: "DELETE" });
      setCart(updated);
      showToast("ok", "Cart cleared.");
    } finally {
      setCartBusy(false);
    }
  }

  async function runStreamMessage(
    text: string,
    confirmAction?: { type: string; confirmation_id: string }
  ) {
    if (!token) return;
    setChatBusy(true);
    setTab("chat");

    const userMsgId = `u_${Date.now()}`;
    const botMsgId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text, timestamp: new Date().toISOString() },
      {
        id: botMsgId,
        role: "assistant",
        content: "",
        agent_steps: [],
        tool_trace: [],
        security_alerts: [],
        streaming: true,
      },
    ]);

    try {
      await streamGenieChat(
        { conversation_id: convId, message: text, confirm_action: confirmAction },
        (ev) => {
          if (ev.event === "agent_step") {
            const st = ev.data as unknown as AgentStep;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botMsgId ? { ...m, agent_steps: [...(m.agent_steps || []), st] } : m
              )
            );
          } else if (ev.event === "tool_trace") {
            const trace = ev.data as unknown as ToolTraceEntry;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botMsgId
                  ? { ...m, tool_trace: [...(m.tool_trace || []), trace] }
                  : m
              )
            );
          } else if (ev.event === "security_alert") {
            const alert = String(ev.data.message || "");
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botMsgId
                  ? { ...m, security_alerts: [...(m.security_alerts || []), alert] }
                  : m
              )
            );
          } else if (ev.event === "token") {
            const delta = String(ev.data.delta || "");
            setMessages((prev) =>
              prev.map((m) => (m.id === botMsgId ? { ...m, content: m.content + delta } : m))
            );
          } else if (ev.event === "done") {
            if (typeof ev.data.conversation_id === "string") {
              setConvId(ev.data.conversation_id);
            }
            const placedOrder = (ev.data.order as Order | null) || null;
            if (placedOrder) setLatestOrder(placedOrder);
            if (ev.data.active_constraints) {
              setActiveConstraints(ev.data.active_constraints as ActiveConstraints);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botMsgId
                  ? {
                      ...m,
                      content: String(ev.data.reply || m.content),
                      agent_steps: (ev.data.agent_steps as AgentStep[]) || m.agent_steps,
                      cards:
                        (ev.data.cards as {
                          restaurants?: Restaurant[];
                          dishes?: Dish[];
                        }) || undefined,
                      suggestions: (ev.data.suggestions as string[]) || [],
                      timestamp: String(ev.data.timestamp || new Date().toISOString()),
                      preview: (ev.data.preview as OrderPreview | null) || null,
                      high_value_stage: Number(ev.data.high_value_stage || 0),
                      order: placedOrder,
                      provider: String(ev.data.provider || ""),
                      model: String(ev.data.model || ""),
                      latency_ms: Number(ev.data.latency_ms || 0),
                      streaming: false,
                    }
                  : m
              )
            );
          }
        },
        token
      );
      await Promise.all([refreshCart(token), refreshLatestOrder(token)]);
    } catch (e) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                content: `Sorry, something went wrong: ${
                  e instanceof Error ? e.message : "Network error"
                }`,
                streaming: false,
              }
            : m
        )
      );
    } finally {
      setChatBusy(false);
    }
  }

  function handleConfirmAction(
    type: "confirm_order" | "confirm_high_value" | "reject_order",
    cid: string
  ) {
    const label =
      type === "confirm_high_value"
        ? "Yes, I approve this high-value order (> ₹2,000)"
        : type === "confirm_order"
        ? "Confirm order"
        : "Cancel preview";
    runStreamMessage(label, { type, confirmation_id: cid });
  }

  if (booting) {
    return (
      <div className="w-full min-h-[100dvh] flex items-center justify-center bg-[#FAF8F5]">
        <div className="flex items-center gap-3 text-[16px] font-semibold text-ink-700">
          <Sparkles className="h-5 w-5 text-saffron-500 animate-spin" />
          Loading Twiggy Genie…
        </div>
      </div>
    );
  }

  if (!user || !token) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === tab) || NAV_ITEMS[0];
  const orderStepIdx = latestOrder ? ORDER_STEPS.indexOf(latestOrder.status) : -1;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white">
      {/* Brand */}
      <div className="min-h-[72px] px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-saffron-500 to-orange-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[17px] font-bold text-ink-900 leading-tight truncate">
              Twiggy Genie
            </p>
            <p className="text-[12.5px] font-medium text-ink-500 mt-0.5 truncate">
              Order over MCP
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav Links */}
      <nav className="p-2.5 space-y-1.5 flex-1 overflow-y-auto">
        <p className="px-2.5 pt-1 pb-1.5 text-[12px] font-bold uppercase tracking-wider text-slate-500">
          Workspace
        </p>
        {NAV_ITEMS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition ${
                active
                  ? "bg-saffron-50 text-saffron-700 border border-saffron-200 shadow-sm"
                  : "text-ink-700 hover:bg-slate-50 border border-transparent"
              }`}
            >
              <div
                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? "bg-saffron-500 text-white" : "bg-slate-100 text-ink-600"
                }`}
              >
                <item.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold leading-tight truncate">{item.label}</p>
                <p className="text-[12.5px] font-medium text-ink-500 truncate mt-0.5">
                  {item.subtitle}
                </p>
              </div>
            </button>
          );
        })}

        {/* Guardrails Summary */}
        <div className="mt-4 rounded-2xl bg-[#FAF8F5] border border-slate-200/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[12px] font-bold uppercase tracking-wide text-ink-600">
              Active Guardrails
            </p>
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-700 uppercase">
              {user.diet}
            </span>
            <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[12px] font-semibold text-ink-700">
              {user.city}
            </span>
          </div>
          {user.allergens.length > 0 ? (
            <div className="text-[13px] font-medium text-rose-700 flex items-start gap-1.5 leading-snug">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="break-words">Blocking: {user.allergens.join(", ")}</span>
            </div>
          ) : (
            <p className="text-[13px] text-ink-500">No allergens blocked.</p>
          )}
          {user.default_budget && (
            <p className="text-[13px] text-ink-600 font-medium">
              Budget: <strong className="text-ink-900">₹{user.default_budget}</strong>
            </p>
          )}
        </div>

        {/* Live Order Tracking Quick Card */}
        {latestOrder && (
          <button
            type="button"
            onClick={() => {
              setTab("orders");
              setMobileNavOpen(false);
            }}
            className="w-full mt-3 text-left rounded-2xl border border-slate-200 bg-white hover:border-saffron-300 p-3 shadow-sm transition space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[12px] font-bold uppercase tracking-wide text-ink-500">
                Latest Order
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold leading-tight ${
                  latestOrder.status === "CANCELLED"
                    ? "bg-rose-100 text-rose-700"
                    : latestOrder.status === "DELIVERED"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-saffron-100 text-saffron-700"
                }`}
              >
                {latestOrder.status === "DELIVERED" ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                ) : (
                  <Clock className="h-3 w-3 shrink-0" />
                )}
                <span>{latestOrder.status.replace(/_/g, " ")}</span>
              </span>
            </div>
            <p className="font-mono text-[14px] font-bold text-ink-900 break-all">
              {latestOrder.order_id}
            </p>
            <p className="text-[13px] font-medium text-ink-600 truncate">
              {latestOrder.restaurant_name} · ₹{latestOrder.charges.grand_total}
            </p>
            {latestOrder.status !== "CANCELLED" && (
              <div className="grid grid-cols-5 gap-1 pt-0.5">
                {ORDER_STEPS.map((st, idx) => (
                  <div
                    key={st}
                    className={`h-1.5 rounded-full ${
                      idx <= orderStepIdx ? "bg-emerald-500" : "bg-slate-200"
                    }`}
                  />
                ))}
              </div>
            )}
          </button>
        )}
      </nav>

      {/* Bottom Account Bar */}
      <div className="p-3.5 border-t border-slate-200 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-full bg-ink-900 text-white text-[14px] font-bold flex items-center justify-center shrink-0">
              {(user.full_name || user.email).charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink-900 truncate leading-tight">
                {user.full_name}
              </p>
              <p className="text-[12px] text-ink-500 truncate mt-0.5">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-ink-600 hover:text-rose-600 transition shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full h-[100dvh] max-w-none overflow-hidden flex bg-[#FAF8F5]">
      {/* Desktop Fixed 240px Sidebar */}
      <aside className="hidden lg:block w-[240px] shrink-0 h-full border-r border-slate-200 overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Collapsible Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/40 flex">
          <div className="w-[260px] max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Flexible Column */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Full-width Slim Header */}
        <header className="min-h-[72px] px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-ink-700 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[21px] sm:text-[26px] lg:text-[28px] font-bold text-ink-900 truncate leading-tight tracking-tight">
                {activeNav.label}
              </h1>
              <p className="text-[13px] sm:text-[14px] font-medium text-ink-500 hidden sm:block truncate mt-0.5">
                {activeNav.subtitle} · Guarded for{" "}
                <span className="font-semibold text-ink-800 uppercase">{user.diet}</span> in{" "}
                {user.city}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 text-[12.5px] lg:text-[13px] font-semibold text-emerald-700 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="font-mono">/mcp</span>
              <span className="text-emerald-400">·</span>
              <span>Streamable HTTP</span>
            </div>

            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="xl:hidden inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-[14px] sm:text-[15px] font-semibold text-ink-900 shadow-sm"
            >
              <ShoppingBag className="h-4 w-4 text-saffron-600" />
              <span>Cart ({cart?.item_count || 0})</span>
            </button>
          </div>
        </header>

        {/* Active Full-Viewport Workspace */}
        <main className="flex-1 min-h-0 w-full overflow-hidden">
          {tab === "chat" && (
            <ChatPanel
              user={user}
              messages={messages}
              busy={chatBusy}
              activeConstraints={activeConstraints}
              personalization={personalization}
              onSend={(t) => runStreamMessage(t)}
              onConfirmAction={handleConfirmAction}
              onQuickAddDish={handleAddToCart}
              onOpenOrder={() => setTab("orders")}
              onRemoveConstraint={async (key) => {
                if (!convId) return;
                const res = await apiFetch<{ active_constraints: ActiveConstraints }>(
                  `/api/conversations/${convId}/constraints`,
                  { method: "PATCH", body: JSON.stringify({ key }) }
                );
                setActiveConstraints(res.active_constraints);
              }}
              onNewChat={async () => {
                if (convId) {
                  await apiFetch(`/api/conversations/${convId}/reset`, { method: "POST" }).catch(() => {});
                }
                setConvId(null);
                setMessages([]);
                setActiveConstraints(null);
              }}
            />
          )}
          {tab === "explore" && (
            <ExplorePanel user={user} onAddToCart={handleAddToCart} />
          )}
          {tab === "orders" && <OrdersPanel />}
          {tab === "profile" && (
            <ProfilePanel
              user={user}
              token={token}
              onUserUpdated={(u) => {
                setUser(u);
                refreshCart(token);
              }}
            />
          )}
        </main>
      </div>

      {/* Desktop Fixed 340px (2xl: 360px) Right Cart Sidebar */}
      <div className="hidden xl:block w-[340px] 2xl:w-[360px] shrink-0 h-full border-l border-slate-200 overflow-hidden bg-white">
        <CartSidebar
          cart={cart}
          busy={cartBusy || chatBusy}
          onUpdateQty={handleUpdateQty}
          onRemove={handleRemoveItem}
          onClear={handleClearCart}
          onPreviewInChat={() => runStreamMessage("show my cart")}
        />
      </div>

      {/* Laptop / Tablet / Mobile Slide-Over Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 xl:hidden bg-black/40 flex justify-end">
          <button
            type="button"
            aria-label="Close cart backdrop"
            className="flex-1"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="w-[340px] max-w-[92vw] h-full bg-white shadow-2xl flex flex-col">
            <div className="flex justify-end px-3 pt-2.5 bg-white border-b border-slate-100 pb-2.5">
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink-600 hover:text-ink-900"
              >
                <X className="h-4 w-4" /> Close Cart
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <CartSidebar
                cart={cart}
                busy={cartBusy || chatBusy}
                onUpdateQty={handleUpdateQty}
                onRemove={handleRemoveItem}
                onClear={handleClearCart}
                onPreviewInChat={() => {
                  setMobileCartOpen(false);
                  runStreamMessage("show my cart");
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[60] rounded-xl px-4 py-3 text-[14px] sm:text-[15px] font-semibold shadow-xl border ${
            toast.kind === "ok"
              ? "bg-emerald-600 text-white border-emerald-700"
              : "bg-rose-600 text-white border-rose-700"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
