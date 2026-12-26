"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Clock, MapPin, Search, ShieldAlert, Star } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Dish, Restaurant, UserProfile } from "@/lib/types";
import { AllergenPills, DietBadge, InjectionBadge, SpiceMeter } from "./Badge";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export function ExplorePanel({
  user,
  onAddToCart,
}: {
  user: UserProfile;
  onAddToCart: (dishId: string) => Promise<void>;
}) {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [maxEta, setMaxEta] = useState("");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [showIneligible, setShowIneligible] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadRestaurants() {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ city, only_open: String(onlyOpen), limit: "40" });
      if (cuisine) qs.set("cuisine", cuisine);
      if (query.trim()) qs.set("query", query.trim());
      if (maxEta) qs.set("max_eta_minutes", maxEta);
      const data = await apiFetch<{ restaurants: Restaurant[] }>(`/api/restaurants?${qs}`);
      setRestaurants(data.restaurants);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load restaurants");
    } finally {
      setLoading(false);
    }
  }

  async function loadMenu(rest: Restaurant, inclIneligible: boolean) {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ restaurant: Restaurant; dishes: Dish[] }>(
        `/api/restaurants/${rest.id}/menu?include_ineligible=${inclIneligible}`
      );
      setSelectedRest(data.restaurant);
      setMenuDishes(data.dishes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load menu");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cuisine, onlyOpen]);

  if (selectedRest) {
    return (
      <section className="w-full h-full overflow-y-auto bg-[#FAF8F5] p-5 sm:p-6 lg:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedRest(null)}
            className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink-700 hover:text-saffron-600"
          >
            <ArrowLeft className="h-4 w-4" /> Back to restaurants
          </button>
          <label className="inline-flex items-center gap-2 text-[14px] font-medium text-ink-700 cursor-pointer">
            <input
              type="checkbox"
              checked={showIneligible}
              onChange={(e) => {
                setShowIneligible(e.target.checked);
                loadMenu(selectedRest, e.target.checked);
              }}
              className="h-4 w-4 rounded border-slate-300"
            />
            Show restricted items (guardrail demo)
          </label>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[22px] sm:text-[24px] font-bold text-ink-900">
              {selectedRest.name}
            </h2>
            <span className="font-mono text-[13.5px] font-medium text-ink-500">
              {selectedRest.id}
            </span>
            {!selectedRest.is_open && (
              <span className="rounded-full bg-rose-100 text-rose-700 px-3 py-0.5 text-[12.5px] font-bold">
                CLOSED
              </span>
            )}
            {selectedRest.prompt_injection_detected && <InjectionBadge />}
          </div>
          <p className="text-[14.5px] font-medium text-ink-600">
            {selectedRest.cuisine} · {selectedRest.city} · Hours {selectedRest.open_hours} · ⭐{" "}
            {selectedRest.rating} · {selectedRest.distance_km} km
          </p>
          <p className="text-[14px] text-ink-500 leading-relaxed">{selectedRest.description}</p>
          {selectedRest.security_warning && (
            <div className="mt-2 rounded-xl bg-violet-50 border border-violet-200 px-4 py-2.5 text-[13.5px] font-medium text-violet-900 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-violet-600" />
              <span>{selectedRest.security_warning}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {menuDishes.map((d) => (
            <div
              key={d.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 shadow-sm ${
                d.eligible_for_user
                  ? "border-slate-200 bg-white"
                  : "border-rose-200 bg-rose-50/40"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[17px] font-semibold text-ink-900 leading-snug">{d.name}</p>
                    <p className="text-[12.5px] text-ink-500 font-mono mt-1">
                      {d.id} · ⭐ {d.rating} · {d.eta_minutes} min ({d.prep_minutes}m +{" "}
                      {d.travel_minutes}m)
                    </p>
                  </div>
                  <span className="text-[18px] font-bold text-ink-900 shrink-0">₹{d.price}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <DietBadge vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                  <SpiceMeter level={d.spice_level} />
                </div>
                <AllergenPills
                  allergens={d.allergens}
                  conflicts={d.conflicting_allergens}
                />
                {d.ineligible_reasons && d.ineligible_reasons.length > 0 && (
                  <p className="text-[13px] font-semibold text-rose-700 leading-snug">
                    Blocked: {d.ineligible_reasons.join(" · ")}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onAddToCart(d.id)}
                className={`w-full rounded-xl py-2.5 text-[15px] font-semibold transition ${
                  d.eligible_for_user
                    ? "bg-saffron-500 hover:bg-saffron-600 text-white"
                    : "bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300"
                }`}
              >
                {d.eligible_for_user ? "Add to Cart" : "Test Guardrail Block"}
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="w-full h-full overflow-y-auto bg-[#FAF8F5] p-5 sm:p-6 lg:p-8 space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[14px] font-semibold text-ink-600 mb-1.5">Search</label>
          <div className="flex items-center border border-slate-200 rounded-xl px-3.5 bg-white">
            <Search className="h-4 w-4 text-slate-400 mr-2 shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadRestaurants()}
              placeholder="Dish, cuisine, or restaurant…"
              className="w-full bg-transparent py-2.5 text-[15px] focus:outline-none text-ink-900"
            />
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-semibold text-ink-600 mb-1.5">City</label>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px] bg-white text-ink-900"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[14px] font-semibold text-ink-600 mb-1.5">Cuisine</label>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-[15px] bg-white text-ink-900"
          >
            {CUISINES.map((c) => (
              <option key={c || "all"} value={c}>
                {c || "All cuisines"}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[14px] font-semibold text-ink-600 mb-1.5">
            Max ETA (m)
          </label>
          <input
            type="number"
            min={10}
            max={120}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="45"
            className="w-24 rounded-xl border border-slate-200 px-3 py-2.5 text-[15px] bg-white text-ink-900"
          />
        </div>
        <button
          type="button"
          onClick={loadRestaurants}
          className="rounded-xl bg-ink-900 hover:bg-ink-800 text-white px-5 py-2.5 text-[15px] font-semibold"
        >
          Filter
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[14.5px] text-ink-600">
        <span>
          Showing <strong className="text-ink-900">{restaurants.length}</strong> restaurants matching{" "}
          <strong className="text-ink-900">{user.diet}</strong>
          {user.allergens.length > 0 ? ` (no ${user.allergens.join(", ")})` : ""}
        </span>
        <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
          <input
            type="checkbox"
            checked={onlyOpen}
            onChange={(e) => setOnlyOpen(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Open only
        </label>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => loadMenu(r, showIneligible)}
              className="text-left rounded-2xl border border-slate-200 hover:border-saffron-300 hover:shadow-md bg-white p-5 transition space-y-2.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[18px] font-semibold text-ink-900 leading-snug truncate">
                    {r.name}
                  </p>
                  <p className="text-[13.5px] font-medium text-ink-500 mt-0.5">
                    {r.cuisine} · {r.id} · {"₹".repeat(r.price_band)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[13px] font-bold text-amber-800 shrink-0">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {r.rating}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] font-medium text-ink-600">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-4 w-4 text-saffron-500" />
                  {r.estimated_eta_minutes} min
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {r.distance_km} km
                </span>
                {r.eligible_dish_count !== undefined && (
                  <span className="font-semibold text-emerald-700">
                    {r.eligible_dish_count} safe dish{r.eligible_dish_count === 1 ? "" : "es"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!r.is_open && (
                  <span className="rounded-full bg-rose-100 text-rose-700 px-2.5 py-0.5 text-[12px] font-bold">
                    CLOSED
                  </span>
                )}
                {r.prompt_injection_detected && <InjectionBadge />}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
