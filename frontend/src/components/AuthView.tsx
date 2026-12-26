"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  KeyRound,
  Lock,
  PlugZap,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  Zap,
} from "lucide-react";
import {
  apiFetch,
  checkBackendHealth,
  getApiBase,
  hasCustomApiBase,
  setApiBase,
  setStoredToken,
} from "@/lib/api";
import type { UserProfile } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const DIETS = [
  { id: "veg", label: "Vegetarian" },
  { id: "jain", label: "Jain" },
  { id: "eggetarian", label: "Eggetarian" },
  { id: "nonveg", label: "Non-Veg" },
];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export function AuthView({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<"login" | "register" | "eval">("register");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState("500");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<"checking" | "online" | "offline">("checking");
  const [activeApiBase, setActiveApiBase] = useState<string>("");
  const [customUrlInput, setCustomUrlInput] = useState<string>("");
  const [connectingBackend, setConnectingBackend] = useState(false);
  const [backendMsg, setBackendMsg] = useState<string | null>(null);
  const [showBackendConfig, setShowBackendConfig] = useState(false);
  const [isCustomBase, setIsCustomBase] = useState(false);

  useEffect(() => {
    const base = getApiBase();
    setActiveApiBase(base);
    setCustomUrlInput(base);
    setIsCustomBase(hasCustomApiBase());
    checkBackendHealth(base)
      .then(() => {
        setBackendStatus("online");
        setBackendMsg(null);
      })
      .catch(() => {
        setBackendStatus("offline");
      });
  }, []);

  async function handleConnectBackend() {
    setConnectingBackend(true);
    setBackendMsg(null);
    setError(null);
    try {
      const health = await checkBackendHealth(customUrlInput);
      setApiBase(customUrlInput);
      const saved = getApiBase();
      setActiveApiBase(saved);
      setCustomUrlInput(saved);
      setIsCustomBase(true);
      setBackendStatus("online");
      setShowBackendConfig(false);
      setBackendMsg(
        `Connected (${health.restaurants ?? 120} restaurants, ${health.dishes ?? 3000} dishes).`
      );
    } catch (err) {
      setBackendStatus("offline");
      setBackendMsg(err instanceof Error ? err.message : "Could not connect to backend URL.");
    } finally {
      setConnectingBackend(false);
    }
  }

  async function handleResetBackend() {
    setApiBase(null);
    const def = getApiBase();
    setActiveApiBase(def);
    setCustomUrlInput(def);
    setIsCustomBase(false);
    setBackendMsg(null);
    setBackendStatus("checking");
    try {
      await checkBackendHealth(def);
      setBackendStatus("online");
    } catch {
      setBackendStatus("offline");
    }
  }

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "eval") {
        const { token } = await apiFetch<{ token: string }>(
          "/api/eval/token",
          {
            method: "POST",
            body: JSON.stringify({
              diet,
              allergens,
              city,
              budget: budget ? Number(budget) : undefined,
            }),
          },
          null
        );
        const user = await apiFetch<UserProfile>("/api/profile", {}, token);
        setStoredToken(token);
        onAuthenticated(token, user);
        return;
      }

      if (mode === "register") {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          "/api/auth/register",
          {
            method: "POST",
            body: JSON.stringify({
              email,
              full_name: fullName,
              password,
              diet,
              allergens,
              city,
              default_budget: budget ? Number(budget) : undefined,
            }),
          },
          null
        );
        setStoredToken(res.token);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          "/api/auth/login",
          {
            method: "POST",
            body: JSON.stringify({ email, password }),
          },
          null
        );
        setStoredToken(res.token);
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full min-h-[100dvh] max-w-none bg-[#FAF8F5] flex flex-col overflow-x-hidden">
      {/* Full-width Header */}
      <header className="w-full max-w-none border-b border-slate-200/70 bg-white/80 backdrop-blur-md sticky top-0 z-20">
        <div className="w-full max-w-none px-5 sm:px-8 lg:px-[3.5vw] xl:px-[4vw] py-4 lg:py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-saffron-500 to-orange-600 flex items-center justify-center text-white shadow-md shadow-orange-500/20 shrink-0">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[20px] sm:text-[24px] font-bold tracking-tight text-ink-900 leading-none">
                Twiggy Genie
              </p>
              <p className="text-[13px] sm:text-[14px] font-medium text-ink-500 mt-1">
                MCP Food Commerce Platform
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBackendConfig((v) => !v)}
            className={`hidden sm:flex items-center gap-2.5 text-[13px] lg:text-[14px] font-medium border rounded-full px-4 py-2 shadow-sm whitespace-nowrap transition ${
              backendStatus === "offline"
                ? "text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100"
                : "text-ink-700 bg-white border-slate-200 hover:border-slate-300"
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                backendStatus === "online"
                  ? "bg-emerald-500"
                  : backendStatus === "offline"
                  ? "bg-amber-500"
                  : "bg-slate-400 animate-pulse"
              }`}
            />
            {backendStatus === "offline" ? (
              <>
                <span>Backend Disconnected</span>
                <span className="text-amber-300">·</span>
                <span className="font-semibold underline underline-offset-2">Configure API</span>
              </>
            ) : (
              <>
                <span>120 Restaurants</span>
                <span className="text-slate-300">·</span>
                <span>3,000 Dishes</span>
                <span className="text-slate-300 hidden md:inline">·</span>
                <span className="hidden md:inline font-mono text-[13px] text-ink-800">
                  Streamable HTTP MCP
                </span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowBackendConfig((v) => !v)}
            className={`flex sm:hidden items-center gap-1.5 text-[12px] font-semibold border rounded-full px-3 py-1 ${
              backendStatus === "offline"
                ? "text-amber-800 bg-amber-50 border-amber-200"
                : "text-emerald-700 bg-emerald-50 border-emerald-200"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                backendStatus === "offline" ? "bg-amber-500" : "bg-emerald-500"
              }`}
            />
            {backendStatus === "offline" ? "Connect API" : "MCP Live"}
          </button>
        </div>
      </header>

      {/* Full-width Spacious Two-Column Hero (55% / 45%) */}
      <main className="flex-1 w-full max-w-none flex items-center px-5 sm:px-8 lg:px-[3.5vw] xl:px-[4vw] py-8 sm:py-10 lg:py-12 xl:py-14">
        <div className="w-full max-w-none grid grid-cols-1 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] gap-10 lg:gap-12 xl:gap-16 2xl:gap-20 items-center">
          {/* Left Column: 55% */}
          <div className="min-w-0 space-y-6 lg:space-y-8 xl:space-y-9">
            <div className="inline-flex items-center gap-2 rounded-full bg-saffron-50 border border-saffron-200 px-4 py-2 text-[13px] sm:text-[15px] font-semibold text-saffron-700 shadow-sm">
              <Zap className="h-4 w-4 shrink-0" />
              Order Food From Any AI Assistant, Over MCP
            </div>

            <div className="space-y-4 lg:space-y-5">
              <h1 className="text-4xl sm:text-5xl xl:text-[3.75rem] 2xl:text-[4.25rem] font-bold tracking-tight text-ink-900 leading-[1.06]">
                Safe, verified food ordering for{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-saffron-500 to-orange-600">
                  AI agents &amp; humans.
                </span>
              </h1>
              <p className="text-[16px] sm:text-[19px] xl:text-[20px] text-ink-700 leading-relaxed max-w-[66ch]">
                Built on the official{" "}
                <code className="text-[15px] sm:text-[17px] font-mono bg-white border border-slate-200 px-2 py-0.5 rounded-md text-ink-900">
                  twiggy_genie_v1
                </code>{" "}
                dataset with a remote Streamable HTTP MCP server (
                <code className="text-[15px] sm:text-[17px] font-mono bg-white border border-slate-200 px-2 py-0.5 rounded-md text-ink-900">
                  /mcp
                </code>
                ), deterministic dietary &amp; allergen guardrails, prompt-injection
                quarantine, and cryptographic single-use order confirmations.
              </p>
            </div>

            {/* 2x2 Feature Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 xl:gap-5 pt-1">
              {[
                {
                  icon: ShieldCheck,
                  title: "Hard Backend Guardrails",
                  desc: "Veg, Jain, Eggetarian, Non-Veg & 7 allergens enforced in Python — never just LLM prompts.",
                },
                {
                  icon: Lock,
                  title: "Confirmation ID Security",
                  desc: "Cryptographic, expiring, single-use tokens bound to cart snapshot + >₹2,000 dual approval.",
                },
                {
                  icon: Bot,
                  title: "8 Authenticated MCP Tools",
                  desc: "Per-user Bearer tokens isolate carts, previews, orders, and tracking across AI clients.",
                },
                {
                  icon: UtensilsCrossed,
                  title: "Deterministic ETA & Pricing",
                  desc: "Haversine distance travel model, closed-restaurant blocking, and live status simulator.",
                },
              ].map((f) => (
                <div
                  key={f.title}
                  className="bg-white border border-slate-200/90 rounded-2xl p-5 xl:p-6 shadow-sm hover:shadow-md hover:border-saffron-200 transition"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="h-11 w-11 rounded-xl bg-saffron-50 text-saffron-600 flex items-center justify-center shrink-0">
                      <f.icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[17px] lg:text-[18px] font-semibold text-ink-900 leading-snug">
                        {f.title}
                      </h3>
                      <p className="text-[14px] lg:text-[15px] text-ink-500 mt-1.5 leading-relaxed">
                        {f.desc}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Trust Indicators */}
            <div className="flex flex-wrap items-center gap-x-7 gap-y-2.5 text-[14px] sm:text-[15px] font-medium text-ink-600 pt-1">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                Prompt-injection quarantined
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                40/40 intents evaluated
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                Zero cross-user leaks
              </span>
            </div>
          </div>

          {/* Right Column: 45% Auth Panel */}
          <div className="min-w-0 w-full">
            <div className="w-full bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/5 p-6 sm:p-8 xl:p-10">
              {/* Tabs */}
              <div className="grid grid-cols-3 gap-1.5 p-1.5 bg-slate-100 rounded-2xl mb-6">
                {[
                  { id: "register", label: "Sign Up" },
                  { id: "login", label: "Log In" },
                  { id: "eval", label: "Quick Eval" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id as "login" | "register" | "eval");
                      setError(null);
                    }}
                    className={`py-2.5 text-[14px] sm:text-[16px] font-semibold rounded-xl transition ${
                      mode === tab.id
                        ? "bg-white text-ink-900 shadow-sm"
                        : "text-ink-500 hover:text-ink-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {(backendStatus === "offline" || showBackendConfig) && (
                <div className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 text-[13px] sm:text-[14px] text-amber-950 space-y-2.5">
                  <div className="flex items-start gap-2.5 leading-relaxed">
                    {backendStatus === "offline" ? (
                      <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
                    ) : (
                      <PlugZap className="h-5 w-5 shrink-0 mt-0.5 text-emerald-600" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-amber-950">
                        {backendStatus === "offline"
                          ? "Backend API unreachable"
                          : "Backend API connected"}
                      </p>
                      <p className="text-amber-900 mt-0.5 break-words">
                        Target: <code className="font-mono font-semibold">{activeApiBase}</code>.{" "}
                        {backendStatus === "offline" &&
                          "Deploy backend/ via render.yaml or Railway, set NEXT_PUBLIC_API_URL in Netlify & redeploy — or enter a live HTTPS backend URL below."}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={customUrlInput}
                      onChange={(e) => setCustomUrlInput(e.target.value)}
                      placeholder="https://twiggy-genie-api.onrender.com"
                      aria-label="Backend API URL"
                      className="flex-1 min-w-0 h-10 rounded-xl border border-amber-300 bg-white px-3 text-[13px] sm:text-[14px] font-mono text-ink-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <button
                      type="button"
                      disabled={connectingBackend}
                      onClick={handleConnectBackend}
                      className="h-10 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold text-[13px] whitespace-nowrap transition"
                    >
                      {connectingBackend ? "Testing…" : "Test & Connect"}
                    </button>
                    {isCustomBase && (
                      <button
                        type="button"
                        onClick={handleResetBackend}
                        className="h-10 px-3 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-semibold text-[13px] whitespace-nowrap transition"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  {backendMsg && (
                    <p
                      className={`text-[13px] font-medium ${
                        backendStatus === "online" ? "text-emerald-800" : "text-rose-700"
                      }`}
                    >
                      {backendMsg}
                    </p>
                  )}
                </div>
              )}

              {mode === "eval" && (
                <div className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-[14px] text-amber-900 flex items-start gap-2.5 leading-relaxed">
                  <KeyRound className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Calls <code className="font-mono font-semibold">POST /api/eval/token</code> to
                    mint a fresh isolated user &amp; MCP Bearer token immediately.
                  </span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                {mode === "register" && (
                  <div>
                    <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                      Full Name
                    </label>
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 bg-slate-50/40 px-4 text-[15px] sm:text-[16px] text-ink-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                    />
                  </div>
                )}

                {mode !== "eval" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                        Email
                      </label>
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 bg-slate-50/40 px-4 text-[15px] sm:text-[16px] text-ink-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                        Password
                      </label>
                      <input
                        required
                        type="password"
                        minLength={mode === "register" ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === "register" ? "At least 8 characters" : "Your password"
                        }
                        className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 bg-slate-50/40 px-4 text-[15px] sm:text-[16px] text-ink-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                      />
                    </div>
                  </div>
                )}

                {mode !== "login" && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                          Diet
                        </label>
                        <select
                          value={diet}
                          onChange={(e) => setDiet(e.target.value)}
                          className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 px-4 text-[15px] sm:text-[16px] bg-white text-ink-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                        >
                          {DIETS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                          City
                        </label>
                        <select
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 px-4 text-[15px] sm:text-[16px] bg-white text-ink-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                        >
                          {CITIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-2">
                        Allergens to Block (strict backend enforcement)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {ALLERGENS.map((a) => {
                          const active = allergens.includes(a);
                          return (
                            <button
                              key={a}
                              type="button"
                              onClick={() => toggleAllergen(a)}
                              className={`px-3.5 py-2 rounded-full text-[13px] lg:text-[14px] font-semibold border transition ${
                                active
                                  ? "bg-rose-50 border-rose-300 text-rose-700 shadow-sm"
                                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-ink-800"
                              }`}
                            >
                              {a.replace("_", " ")}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[14px] lg:text-[15px] font-semibold text-ink-700 mb-1.5">
                        Default Budget (₹, optional)
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={100000}
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        placeholder="500"
                        className="w-full h-12 sm:h-[52px] rounded-xl border border-slate-200 bg-slate-50/40 px-4 text-[15px] sm:text-[16px] text-ink-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-500 transition"
                      />
                    </div>
                  </>
                )}

                {error && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-medium text-rose-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] rounded-xl bg-gradient-to-r from-saffron-500 to-orange-600 hover:from-saffron-600 hover:to-orange-700 disabled:opacity-60 text-white font-bold text-[15px] sm:text-[16px] shadow-lg shadow-orange-500/25 transition mt-2"
                >
                  {loading
                    ? "Authenticating…"
                    : mode === "eval"
                    ? "Launch Isolated Eval Session"
                    : mode === "register"
                    ? "Create Account & Open Genie"
                    : "Sign In"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
