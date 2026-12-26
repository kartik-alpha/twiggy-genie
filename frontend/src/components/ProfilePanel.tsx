"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, MapPin, Shield, Terminal, Trash2 } from "lucide-react";
import { apiFetch, getApiBase } from "@/lib/api";
import type { UserProfile } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

interface AuditEntry {
  id: number;
  action: string;
  outcome: string;
  channel: string;
  resource_id: string | null;
  created_at: string;
}

export function ProfilePanel({
  user,
  token,
  onUserUpdated,
}: {
  user: UserProfile;
  token: string;
  onUserUpdated: (u: UserProfile) => void;
}) {
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [city, setCity] = useState(user.city);
  const [budget, setBudget] = useState(user.default_budget ? String(user.default_budget) : "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [logs, setLogs] = useState<AuditEntry[]>([]);

  const [addrLabel, setAddrLabel] = useState("Office");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrLat, setAddrLat] = useState("12.9716");
  const [addrLng, setAddrLng] = useState("77.5946");

  useEffect(() => {
    apiFetch<{ logs: AuditEntry[] }>("/api/audit-logs?limit=25")
      .then((d) => setLogs(d.logs))
      .catch(() => {});
  }, [user]);

  const toggleAllergen = (a: string) => {
    setAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]));
  };

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const updated = await apiFetch<UserProfile>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          diet,
          allergens,
          city,
          default_budget: budget ? Number(budget) : null,
        }),
      });
      onUserUpdated(updated);
      setMsg("Profile saved. Any pending order confirmation IDs were invalidated for safety.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!addrLine1.trim()) return;
    await apiFetch("/api/addresses", {
      method: "POST",
      body: JSON.stringify({
        label: addrLabel,
        line1: addrLine1,
        city,
        lat: Number(addrLat),
        lng: Number(addrLng),
        is_default: true,
      }),
    });
    const refreshed = await apiFetch<UserProfile>("/api/profile");
    onUserUpdated(refreshed);
    setAddrLine1("");
  }

  async function deleteAddr(id: number) {
    await apiFetch(`/api/addresses/${id}`, { method: "DELETE" });
    const refreshed = await apiFetch<UserProfile>("/api/profile");
    onUserUpdated(refreshed);
  }

  async function copy(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  }

  const mcpUrl = `${getApiBase()}/mcp`;
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          transport: "streamable-http",
          headers: {
            Authorization: `Bearer ${token.slice(0, 14)}...YOUR_TOKEN`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <section className="w-full h-full overflow-y-auto bg-[#FAF8F5] p-5 sm:p-6 lg:p-8 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Preferences */}
        <form
          onSubmit={saveProfile}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <div>
            <h2 className="text-[22px] font-bold text-ink-900">Dietary &amp; Safety Profile</h2>
            <p className="text-[14px] text-ink-500 mt-1 break-all">{user.email}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[14px] font-semibold text-ink-700 mb-1.5">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as UserProfile["diet"])}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px] bg-white text-ink-900"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-semibold text-ink-700 mb-1.5">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px] bg-white text-ink-900"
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
            <label className="block text-[14px] font-semibold text-ink-700 mb-2">
              Blocked Allergens
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold border transition ${
                    allergens.includes(a)
                      ? "bg-rose-50 border-rose-300 text-rose-700"
                      : "bg-slate-50 border-slate-200 text-slate-600"
                  }`}
                >
                  {a.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[14px] font-semibold text-ink-700 mb-1.5">
              Default Budget (₹)
            </label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="e.g. 500"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px] text-ink-900"
            />
          </div>

          {msg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-[14px] font-medium text-emerald-800">
              {msg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-saffron-500 hover:bg-saffron-600 text-white px-5 py-2.5 text-[15px] font-semibold disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save Preferences"}
          </button>
        </form>

        {/* MCP Connection Box */}
        <div className="rounded-2xl bg-slate-900 text-slate-100 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-5 w-5 text-saffron-400" />
              <h3 className="text-[19px] font-bold">Connect Any AI Client via MCP</h3>
            </div>
            <span className="rounded-full bg-emerald-900/70 text-emerald-300 text-[12px] font-bold px-2.5 py-0.5">
              Streamable HTTP
            </span>
          </div>
          <div className="space-y-1.5">
            <p className="text-[13px] font-medium text-slate-300">Remote Endpoint</p>
            <div className="flex items-center justify-between bg-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-[14px]">
              <span className="truncate">{mcpUrl}</span>
              <button
                type="button"
                onClick={() => copy("url", mcpUrl)}
                className="text-slate-300 hover:text-white ml-2 shrink-0"
              >
                {copied === "url" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-[13px] font-medium text-slate-300 flex items-center gap-1.5">
              <KeyRound className="h-4 w-4" /> Active Bearer Token (private to your account)
            </p>
            <div className="flex items-center justify-between bg-slate-800 rounded-xl px-3.5 py-2.5 font-mono text-[13.5px]">
              <span className="truncate">{token.slice(0, 12)}••••••••••••••••••••</span>
              <button
                type="button"
                onClick={() => copy("tok", token)}
                className="text-amber-300 hover:text-white ml-2 shrink-0"
              >
                {copied === "tok" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <pre className="bg-slate-950 rounded-xl p-4 text-[12.5px] sm:text-[13px] text-slate-200 overflow-x-auto leading-relaxed">
            {mcpConfigSnippet}
          </pre>
        </div>
      </div>

      {/* Addresses */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
        <h3 className="text-[19px] font-bold text-ink-900 flex items-center gap-2">
          <MapPin className="h-5 w-5 text-saffron-500" /> Delivery Addresses
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
          {user.addresses.map((a) => (
            <div
              key={a.id}
              className="rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-2"
            >
              <div>
                <p className="text-[16px] font-bold text-ink-900">
                  {a.label}{" "}
                  {a.is_default && (
                    <span className="ml-1.5 rounded-full bg-emerald-50 text-emerald-700 text-[12px] font-semibold px-2 py-0.5">
                      Default
                    </span>
                  )}
                </p>
                <p className="text-[14px] text-ink-600 mt-1">{a.line1}</p>
                <p className="text-[12.5px] text-ink-500 font-mono mt-0.5">
                  {a.city} · ({a.lat.toFixed(4)}, {a.lng.toFixed(4)})
                </p>
              </div>
              {user.addresses.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteAddr(a.id)}
                  className="text-slate-400 hover:text-rose-600 p-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <form onSubmit={addAddress} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            value={addrLabel}
            onChange={(e) => setAddrLabel(e.target.value)}
            placeholder="Label"
            className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px]"
          />
          <input
            value={addrLine1}
            onChange={(e) => setAddrLine1(e.target.value)}
            placeholder="Street address"
            className="lg:col-span-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px]"
          />
          <input
            value={addrLat}
            onChange={(e) => setAddrLat(e.target.value)}
            placeholder="Lat"
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-[15px] font-mono"
          />
          <div className="flex gap-2">
            <input
              value={addrLng}
              onChange={(e) => setAddrLng(e.target.value)}
              placeholder="Lng"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-[15px] font-mono"
            />
            <button
              type="submit"
              className="rounded-xl bg-ink-900 text-white px-4 py-2.5 text-[15px] font-semibold shrink-0"
            >
              Add
            </button>
          </div>
        </form>
      </div>

      {/* Audit Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3 shadow-sm">
        <h3 className="text-[19px] font-bold text-ink-900 flex items-center gap-2">
          <Shield className="h-5 w-5 text-emerald-600" /> Personal Security &amp; MCP Audit Log
        </h3>
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-[13.5px] sm:text-[14px]">
            <thead className="bg-slate-50 text-ink-700 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Outcome</th>
                <th className="px-4 py-3 font-semibold">Channel</th>
                <th className="px-4 py-3 font-semibold">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-ink-800">{l.action}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${
                        l.outcome === "ok"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {l.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-3 uppercase font-medium text-ink-600">{l.channel}</td>
                  <td className="px-4 py-3 font-mono text-ink-600">{l.resource_id || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
