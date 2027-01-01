// Server-only: le calendrier d'un point relais tel que le Core l'applique au guichet (D-374) et la forme que lit l'écran.
//
// Core : { timezone, hours: [{ dayOfWeek: 1 (lundi) … 7 (dimanche), opensAt: "HH:mm", closesAt: "HH:mm" }], closures, openNow,
// nextOpening, closedBecause }. Écran : une ligne par jour { dayOfWeek: "MONDAY"…, openTime, closeTime, isClosed }.
// Sans aucun horaire déclaré, le relais est toujours ouvert ; dès qu'il y a des horaires, un jour absent est fermé.
// Les anciens horaires `…/mine/opening-hours` restent descriptifs : chaque point doit les redéclarer ici.
import { coreInstant } from "@/lib/bff/coreDates";
import type { Closure, OpeningHour, Schedule } from "@/services/managerService";
export type { Closure, Schedule };

export const DAY_NAMES: OpeningHour["dayOfWeek"][] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

export interface CoreHours { dayOfWeek: number; opensAt: string; closesAt: string }
const hhmm = (v: unknown): string => (typeof v === "string" ? v.slice(0, 5) : "");

/** Calendrier du Core → forme de l'écran (sept lignes, jours non déclarés = fermés quand il y a des horaires). */
export function toSchedule(raw: unknown): Schedule {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const core = (Array.isArray(r.hours) ? r.hours : []) as CoreHours[];
  const declared = core.length > 0;
  const hours = DAY_NAMES.map((day, i): OpeningHour => {
    const found = core.find((h) => Number(h.dayOfWeek) === i + 1);
    return found
      ? { dayOfWeek: day, openTime: hhmm(found.opensAt), closeTime: hhmm(found.closesAt), isClosed: false }
      : { dayOfWeek: day, openTime: declared ? null : "08:00", closeTime: declared ? null : "18:00", isClosed: declared || day === "SUNDAY" };
  });
  const closures = (Array.isArray(r.closures) ? r.closures : []).flatMap((c): Closure[] => {
    const x = c as Record<string, unknown>;
    return typeof x?.id === "string" && typeof x.startsOn === "string" && typeof x.endsOn === "string"
      ? [{ id: x.id, startsOn: x.startsOn, endsOn: x.endsOn, label: (x.label as string) ?? null, reason: (x.reason as string) ?? null }]
      : [];
  });
  return {
    timezone: typeof r.timezone === "string" ? r.timezone : "",
    declared,
    hours,
    closures,
    openNow: r.openNow !== false,
    nextOpening: coreInstant(r.nextOpening) ?? null,
    closedBecause: typeof r.closedBecause === "string" ? r.closedBecause : null,
  };
}

/** Semaine de l'écran → corps du Core ; `null` si la semaine est inutilisable (heure absente ou fermeture avant l'ouverture). */
export function toCoreSchedule(timezone: string, week: OpeningHour[]): { timezone: string; hours: CoreHours[] } | null {
  const hours: CoreHours[] = [];
  for (const h of week) {
    if (h.isClosed) continue;
    const opens = hhmm(h.openTime);
    const closes = hhmm(h.closeTime);
    if (!/^\d{2}:\d{2}$/.test(opens) || !/^\d{2}:\d{2}$/.test(closes) || opens >= closes) return null;
    const idx = DAY_NAMES.indexOf(h.dayOfWeek);
    if (idx < 0) return null;
    hours.push({ dayOfWeek: idx + 1, opensAt: opens, closesAt: closes });
  }
  // Un fuseau est obligatoire dès qu'il y a des horaires ; sans horaire, le relais est de nouveau toujours ouvert.
  if (hours.length > 0 && !timezone.trim()) return null;
  return { timezone: timezone.trim(), hours };
}
