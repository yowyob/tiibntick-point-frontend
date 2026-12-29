/**
 * Recherche du livreur suivant, côté guichet (code de sortie) : `GET /api/v1/parcel-codes/couriers/search?relayPointId=&q=`.
 *
 * Règle du Core (CourierSearchService) reprise ici pour ne pas appeler pour rien : 3 caractères au moins après suppression des blancs
 * autour (un numéro complet, 8 chiffres ou plus, les dépasse toujours : il n'a pas de règle à part pour entrer). Le Core fait foi : un
 * refus `SEARCH_TOO_SHORT` est traité comme « trop court » même si ce contrôle local avait laissé passer.
 * Un résultat ne porte JAMAIS de téléphone ni d'e-mail : seuls les champs ci-dessous sont gardés, tout le reste est jeté.
 * Logique pure : aucun réseau, aucun DOM.
 */
export const MIN_QUERY_CHARS = 3;
export const MAX_QUERY_CHARS = 64;

export type QueryReadiness = "empty" | "too_short" | "ready";

/** Le texte tapé permet-il de chercher ? « empty » : rien de tapé ; « too_short » : moins de 3 caractères. */
export function queryReadiness(raw: string): QueryReadiness {
  const q = raw.trim();
  if (!q) return "empty";
  return q.length >= MIN_QUERY_CHARS ? "ready" : "too_short";
}

export type CourierAvailability = "AVAILABLE" | "PAUSED" | "UNKNOWN";

/** Un livreur tel que le guichet peut le voir : jamais de téléphone, nom de famille réduit à son initiale par le Core. */
export interface CourierHit {
  userId: string;
  displayName: string;
  photoUrl: string | null;
  availability: CourierAvailability;
  rating: number | null;
}

const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Une photo n'est affichée que si c'est une adresse https ou une image en data URL ; toute autre forme (chemin, http, script) est écartée. */
export function safePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v || v.length > 200_000) return null;
  if (/^https:\/\/[^\s]+$/i.test(v) && v.length <= 2048) return v;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v)) return v;
  return null;
}

/** Réponse du Core au format d'affichage ; les lignes sans identifiant valide ou sans nom sont écartées, les champs inconnus jetés. */
export function normalizeCouriers(raw: unknown): CourierHit[] {
  if (!Array.isArray(raw)) return [];
  const out: CourierHit[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const d = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const userId = typeof d.userId === "string" ? d.userId.trim() : "";
    const displayName = typeof d.displayName === "string" ? d.displayName.trim() : "";
    if (!UUID.test(userId) || !displayName || seen.has(userId)) continue;
    seen.add(userId);
    const rating = typeof d.rating === "number" && Number.isFinite(d.rating) ? Math.min(5, Math.max(0, d.rating)) : null;
    out.push({
      userId,
      displayName,
      photoUrl: safePhotoUrl(d.photoUrl),
      availability: d.availability === "AVAILABLE" ? "AVAILABLE" : d.availability === "PAUSED" ? "PAUSED" : "UNKNOWN",
      rating,
    });
  }
  return out;
}

type ErrLike = { response?: { status?: number; data?: unknown } } | null | undefined;

/** Le Core a-t-il refusé la requête parce que la recherche est trop courte (400 SEARCH_TOO_SHORT) ? */
export function isSearchTooShort(err: unknown): boolean {
  const e = err as ErrLike;
  const data = e?.response?.data;
  if (e?.response?.status !== 400 || !data || typeof data !== "object") return false;
  const body = data as Record<string, unknown>;
  const props = body.properties as Record<string, unknown> | undefined;
  return body.code === "SEARCH_TOO_SHORT" || props?.code === "SEARCH_TOO_SHORT";
}

/** Clé de traduction de la disponibilité. */
export const availabilityKey = (a: CourierAvailability): string =>
  a === "AVAILABLE" ? "parcel.courier.available" : a === "PAUSED" ? "parcel.courier.paused" : "parcel.courier.unknown";

/** Initiales pour la pastille quand il n'y a pas de photo (deux lettres au plus). */
export function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((p) => [...p][0]?.toUpperCase() ?? "").join("").slice(0, 2);
}
