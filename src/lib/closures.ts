/**
 * Fermetures exceptionnelles d'un point relais : dates « jour entier » (AAAA-MM-JJ, sans fuseau), bornes comprises.
 * Logique pure : le jour d'aujourd'hui se lit dans le fuseau du point, jamais dans celui du navigateur.
 */
export type ClosureDay = { id: string; startsOn: string; endsOn: string; label?: string | null; reason?: string | null };
export type ClosureState = "ongoing" | "upcoming" | "past";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

const utc = (day: string) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000);

/** Le jour (AAAA-MM-JJ) qu'il est maintenant dans `timezone` ; à défaut de fuseau lisible, celui de l'appareil. */
export function todayIn(timezone: string | undefined, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  }
}

/** Un jour en toutes lettres dans la langue active (« ven. 8 mars 2027 ») ; le jour ne change jamais avec le fuseau de l'appareil. */
export function formatDay(day: string, language: string): string {
  if (!DAY.test(day)) return day;
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "fr-FR", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(utc(day)));
}

/** Instant lisible (« 1 janvier 2027 à 08:00 ») dans le fuseau du point, sans les secondes. */
export function formatMoment(iso: string, language: string, timezone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const opts: Intl.DateTimeFormatOptions = { dateStyle: "long", timeStyle: "short" };
  try { return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "fr-FR", { ...opts, timeZone: timezone || undefined }).format(d); }
  catch { return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "fr-FR", opts).format(d); }
}

export function closureState(c: Pick<ClosureDay, "startsOn" | "endsOn">, today: string): ClosureState {
  if (c.endsOn < today) return "past";
  return c.startsOn > today ? "upcoming" : "ongoing";
}

/** Jours avant le début d'une fermeture à venir (0 = aujourd'hui). */
export const daysUntil = (day: string, today: string) => Math.max(daysBetween(today, day), 0);

/** Dans l'ordre : en cours, puis à venir du plus proche au plus lointain, puis passées. */
export function sortClosures<T extends ClosureDay>(list: T[], today: string): T[] {
  const rank: Record<ClosureState, number> = { ongoing: 0, upcoming: 1, past: 2 };
  return [...list].sort((a, b) => rank[closureState(a, today)] - rank[closureState(b, today)] || a.startsOn.localeCompare(b.startsOn));
}

/** La fermeture qui concerne le plus tôt (en cours, sinon la prochaine) ; null s'il n'y en a pas. */
export function nextClosure<T extends ClosureDay>(list: T[], today: string): T | null {
  return sortClosures(list, today).find((c) => closureState(c, today) !== "past") ?? null;
}

/** Ce qui empêche d'enregistrer une période : null si elle est valable. */
export function rangeProblem(startsOn: string, endsOn: string): "incomplete" | "order" | "too_long" | null {
  if (!DAY.test(startsOn) || !DAY.test(endsOn)) return "incomplete";
  if (endsOn < startsOn) return "order";
  return daysBetween(startsOn, endsOn) + 1 > MAX_DAYS ? "too_long" : null;
}
