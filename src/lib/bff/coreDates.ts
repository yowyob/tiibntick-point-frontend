// Server-only: dates du Core → texte que les écrans savent lire.
//
// Le Core n'envoie pas ses dates au format ISO annoncé par son contrat : un instant est un nombre de secondes depuis 1970
// avec décimales (`1798740653.737`), une date seule (`LocalDate`) et une date-heure sans fuseau sont des tableaux
// (`[2027,3,8]`, `[2027,3,8,10,30,0,0]`). Lus tels quels, ils donnent « Invalid Date », janvier 1970, ou sont écartés par
// un écran qui attend du texte (une fermeture exceptionnelle créée n'apparaissait jamais dans la liste). On convertit donc
// une fois, à l'arrivée de la réponse, selon le NOM du champ : un montant ou un compteur n'est jamais touché.
const MAX_DEPTH = 8;
const INSTANT_KEY = /(At|Until|Since)$|^(until|deadline|nextOpening|since)$/;
const LOCAL_DATE_KEY = /(On|Date)$/;

/** Nombre de secondes (1973 → 5138) ou de millisecondes → ISO ; rien d'autre. */
function numberToIso(n: number): string | null {
  if (!Number.isFinite(n)) return null;
  const ms = n >= 1e8 && n < 1e11 ? n * 1000 : n >= 1e11 && n < 1e14 ? n : null;
  return ms == null ? null : new Date(ms).toISOString();
}

const isParts = (v: unknown, min: number, max: number): v is number[] =>
  Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => typeof x === "number" && Number.isFinite(x));

const pad = (n: number) => String(n).padStart(2, "0");

/** `[2027,3,8]` → `2027-03-08` (jamais de fuseau : un jour reste ce jour-là). */
export function coreLocalDate(v: unknown): string | null {
  if (!isParts(v, 3, 3)) return null;
  const [y, m, d] = v;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Tableau date-heure du Core (heure du serveur, UTC) → ISO. */
function partsToIso(v: unknown): string | null {
  if (!isParts(v, 3, 7)) return null;
  const [y, mo, d, h = 0, mi = 0, s = 0, ns = 0] = v;
  const t = Date.UTC(y, mo - 1, d, h, mi, s, Math.floor(ns / 1e6));
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Un instant du Core (secondes, millisecondes, tableau, ou déjà du texte) → ISO ; `undefined` s'il n'y en a pas. */
export function coreInstant(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "number") return numberToIso(v) ?? undefined;
  if (Array.isArray(v)) return partsToIso(v) ?? undefined;
  if (typeof v === "string") return /^\d+(\.\d+)?$/.test(v) ? numberToIso(Number(v)) ?? v : v;
  return undefined;
}

/** Convertit en place les dates d'une réponse du Core (champs reconnus à leur nom). */
export function normalizeCoreDates<T>(value: T, depth = 0): T {
  if (depth > MAX_DEPTH || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = normalizeCoreDates(value[i], depth + 1);
    return value;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const v = record[key];
    if (typeof v === "number" && INSTANT_KEY.test(key)) {
      const iso = numberToIso(v);
      if (iso) record[key] = iso;
    } else if (Array.isArray(v) && v.length > 0 && typeof v[0] === "number") {
      // Un tableau de nombres sous un champ de date est une date du Core ; sous tout autre nom (coordonnées…) il reste tel quel.
      if (LOCAL_DATE_KEY.test(key) && v.length === 3) record[key] = coreLocalDate(v) ?? v;
      else if ((INSTANT_KEY.test(key) || LOCAL_DATE_KEY.test(key)) && v.length > 3) record[key] = partsToIso(v) ?? v;
      else if (INSTANT_KEY.test(key) && v.length === 3) record[key] = coreLocalDate(v) ?? v;
    } else if (v !== null && typeof v === "object") {
      record[key] = normalizeCoreDates(v, depth + 1);
    }
  }
  return value;
}
