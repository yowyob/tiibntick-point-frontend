import axios from "@/lib/axios";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { SESSION_UPDATED_EVENT, USER_STORAGE_KEY, type User } from "@/context/AuthContext";
import { normalizeStorage, type StorageEntry } from "@/lib/storage";
import type { RelayParcelEntry, RelayPoint, RelayPointPricingPolicy } from "@/types/relayPoint";

/**
 * Appels de l'espace gestionnaire. Tout passe par le BFF de ce front (`/api/**`), qui transmet au Core avec la session
 * Yowyob One ID de la personne ; le Core décide (propriétaire du point, permissions), ce fichier ne contrôle rien.
 */
export interface ManagerMe {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  relayPoints: RelayPoint[];
  /** Le point du jeton (l'antenne de la session), sinon le plus récent. */
  currentRelayPointId: string | null;
}

export interface ExpectedParcel {
  deliveryNeedId: string;
  deliveryId?: string | null;
  title?: string | null;
  status?: string | null;
  recipientFirstName?: string | null;
  recipientLastName?: string | null;
  createdAt?: string | null;
  /** Comment le destinataire est joint : ACCOUNT, EXTERNAL ou NO_CONTACT (le Core peut en ajouter ; inconnu = non affiché). */
  recipientMode?: string | null;
  /** État du contact du destinataire : ACCOUNT (compte TiiBnTick), CONTACT (adresse ou numéro donné), NONE (personne à joindre). Le contact lui-même n'est jamais donné. */
  recipientContact?: RecipientContact | null;
}

export type RecipientContact = "ACCOUNT" | "CONTACT" | "NONE";

export interface Closure { id: string; startsOn: string; endsOn: string; label?: string | null; reason?: string | null }
/** Calendrier d'un point relais, tel que l'écran le lit (voir `lib/bff/schedule.ts`). */
export interface Schedule {
  timezone: string;
  /** Aucun horaire déclaré : le relais est toujours ouvert. */
  declared: boolean;
  hours: OpeningHour[];
  closures: Closure[];
  openNow: boolean;
  nextOpening: string | null;
  closedBecause: string | null;
}

/** Une ligne d'horaires du Core : `dayOfWeek` MONDAY…SUNDAY, heures « HH:mm ». */
export interface OpeningHour {
  dayOfWeek: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}

export const DAYS: OpeningHour["dayOfWeek"][] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

const data = <T,>(res: { data: { data: T } }): T => res.data.data;

export async function getMe(): Promise<ManagerMe> {
  return data(await axios.get("/api/relay-auth/me"));
}
export async function getParcels(pointId: string): Promise<RelayParcelEntry[]> {
  return data(await axios.get(`/api/relay-points/${pointId}/parcels`));
}
export async function getExpected(pointId: string): Promise<ExpectedParcel[]> {
  const list = data<unknown[]>(await axios.get(`/api/relay-points/${pointId}/expected-parcels`));
  return (Array.isArray(list) ? list : []).map(normalizeExpected);
}

/** Un colis attendu : l'état du contact n'est repris que s'il est connu (ACCOUNT, CONTACT, NONE), jamais deviné. */
export function normalizeExpected(raw: unknown): ExpectedParcel {
  const p = (raw && typeof raw === "object" ? raw : {}) as ExpectedParcel & Record<string, unknown>;
  const contact = p.recipientContact === "ACCOUNT" || p.recipientContact === "CONTACT" || p.recipientContact === "NONE" ? p.recipientContact : null;
  return { ...p, recipientMode: typeof p.recipientMode === "string" && p.recipientMode ? p.recipientMode : null, recipientContact: contact };
}

/** Fin de garde et rappels des colis déposés à ce point (route nouvelle du Core ; aucun contact dans la réponse). */
export async function getStorage(pointId: string): Promise<StorageEntry[]> {
  const res = await axios.get(`/api/relay-points/${pointId}/storage`, { headers: { "Cache-Control": "no-store" } });
  return normalizeStorage(res.data);
}

/** Fin de garde et rappels des colis déposés à tous les points de la personne. */
export async function getMyStorage(): Promise<StorageEntry[]> {
  const res = await axios.get("/api/relay-points/mine/storage", { headers: { "Cache-Control": "no-store" } });
  return normalizeStorage(res.data);
}
/**
 * Calendrier que le guichet applique (horaires avec fuseau, fermetures, ouvert maintenant) : `/api/relay-points/{id}/schedule`
 * → `GET|PUT …/mine/schedule` ; fermetures : `POST …/closures`, `DELETE …/closures/{closureId}`. Les anciens horaires
 * `…/mine/opening-hours` ne sont que descriptifs : un point doit les redéclarer ici pour qu'ils soient appliqués.
 */
export async function getSchedule(pointId: string): Promise<Schedule> {
  return data(await axios.get(`/api/relay-points/${pointId}/schedule`, { headers: { "Cache-Control": "no-store" } }));
}
export async function saveSchedule(pointId: string, timezone: string, week: OpeningHour[]): Promise<Schedule> {
  return data(await axios.put(`/api/relay-points/${pointId}/schedule`, { timezone, hours: week }));
}
export async function addClosure(pointId: string, closure: { startsOn: string; endsOn: string; label?: string; reason?: string }): Promise<void> {
  await axios.post(`/api/relay-points/${pointId}/closures`, closure);
}
export async function removeClosure(pointId: string, closureId: string): Promise<void> {
  await axios.delete(`/api/relay-points/${pointId}/closures/${closureId}`);
}
export async function getPricing(pointId: string): Promise<RelayPointPricingPolicy | null> {
  try {
    return data(await axios.get(`/api/relay-points/${pointId}/pricing`));
  } catch (e) {
    // 404 : pas encore de politique de frais pour ce point (état normal d'un point neuf).
    if ((e as { response?: { status?: number } })?.response?.status === 404) return null;
    throw e;
  }
}
export async function savePricing(pointId: string, policy: Partial<RelayPointPricingPolicy>): Promise<RelayPointPricingPolicy> {
  return data(await axios.put(`/api/relay-points/${pointId}/pricing`, policy));
}
export async function saveCapacity(pointId: string, capacity: number): Promise<{ capacity: number; currentLoad: number; freePlaces: number }> {
  return data(await axios.put(`/api/relay-points/${pointId}/capacity`, { capacity }));
}
export async function setPointActive(pointId: string, active: boolean) {
  return data(await axios.patch(`/api/relay-points/${pointId}/active`, { active }));
}
export async function deposit(body: { trackingNumber: string; relayPointId: string; driverId: string; verificationMethod: string; verificationReference?: string }) {
  return data(await axios.post("/api/handovers/deposit", body));
}
export async function pickup(body: { trackingNumber: string; relayPointId: string; recipientOtp: string; overrideReason?: string }) {
  return data(await axios.post("/api/handovers/pickup", body));
}

/**
 * Passe la session sur un autre point du propriétaire (antenne Kernel = `kernelAgencyId`) : de nouveaux jetons, car les
 * lectures « du point courant » (colis attendus, horaires) suivent l'antenne du jeton. Renvoie la session à adopter.
 */
export async function switchToPoint(point: RelayPoint, tenantId?: string): Promise<User> {
  const token = await freshAccessToken();
  if (!token) throw new Error("session");
  const res = await fetch("/api/auth/sso/contexts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ tenantId, organizationId: point.kernelOrganizationId ?? null, agencyId: point.kernelAgencyId ?? null }),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.session?.token) throw new Error(body.message || "switch");
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(body.session));
  window.dispatchEvent(new Event(SESSION_UPDATED_EVENT));
  return body.session as User;
}

/** `photoUrls` : toutes les images du point (devanture, intérieur, galerie), six au plus (D-403). */
export interface RelayVisuals { storefrontPhotoUrl?: string | null; shopPhotoUrl?: string | null; photoUrls?: string[] }
export type VisualKind = "storefront" | "shop" | "gallery";
export async function getVisuals(pointId: string): Promise<RelayVisuals> {
  return data(await axios.get(`/api/relay-points/${pointId}/visuals`, { headers: { "Cache-Control": "no-store" } }));
}
export async function uploadVisual(pointId: string, kind: VisualKind, file: File): Promise<RelayVisuals> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  return data(await axios.post(`/api/relay-points/${pointId}/visuals`, form));
}
/** Retire une image du point (galerie, devanture ou intérieur), désignée par son nom de fichier. */
export async function removeVisual(pointId: string, fileName: string): Promise<RelayVisuals> {
  return data(await axios.delete(`/api/relay-points/${pointId}/visuals`, { params: { name: fileName } }));
}
