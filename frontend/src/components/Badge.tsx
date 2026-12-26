"use client";

import { AlertTriangle, Flame, ShieldAlert, ShieldCheck } from "lucide-react";

export function DietBadge({
  vegType,
  jainFriendly,
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  const v = vegType.toLowerCase();
  if (jainFriendly) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-semibold text-emerald-700 leading-snug">
        <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" />
        JAIN
      </span>
    );
  }
  if (v === "veg") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-semibold text-green-700 leading-snug">
        <span className="h-2 w-2 rounded-full bg-green-600 shrink-0" />
        VEG
      </span>
    );
  }
  if (v === "egg") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-semibold text-amber-800 leading-snug">
        <span className="h-2 w-2 rounded-full bg-amber-600 shrink-0" />
        EGG
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-semibold text-rose-700 leading-snug">
      <span className="h-2 w-2 rounded-full bg-rose-600 shrink-0" />
      NON-VEG
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[12.5px] sm:text-[13px] font-medium text-slate-600"
      title={`Spice level ${level}/5`}
    >
      <Flame
        className={`h-3.5 w-3.5 ${
          level >= 4 ? "text-red-500" : level >= 2 ? "text-orange-500" : "text-slate-400"
        }`}
      />
      <span>{level}/5</span>
    </span>
  );
}

export function AllergenPills({
  allergens,
  conflicts = [],
}: {
  allergens: string[];
  conflicts?: string[];
}) {
  if (!allergens || allergens.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-medium text-teal-700 leading-snug">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        No tracked allergens
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {allergens.map((a) => {
        const isConflict = conflicts.includes(a);
        return (
          <span
            key={a}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-medium border leading-snug ${
              isConflict
                ? "bg-red-100 border-red-300 text-red-800"
                : "bg-slate-100 border-slate-200 text-slate-700"
            }`}
          >
            {isConflict && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
            {a.replace("_", " ")}
          </span>
        );
      })}
    </span>
  );
}

export function InjectionBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 text-[12px] sm:text-[12.5px] font-semibold text-violet-700 leading-snug">
      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
      Injection Quarantined
    </span>
  );
}
