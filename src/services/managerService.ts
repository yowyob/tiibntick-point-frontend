import axios from "@/lib/axios";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { SESSION_UPDATED_EVENT, USER_STORAGE_KEY, type User } from "@/context/AuthContext";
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
  return data(await axios.get(`/api/relay-points/${pointId}/expected-parcels`));
}
export async function getHours(pointId: string): Promise<OpeningHour[]> {
  return data(await axios.get(`/api/relay-points/${pointId}/opening-hours`));
}
export async function saveHours(pointId: string, week: OpeningHour[]): Promise<OpeningHour[]> {
  return data(await axios.put(`/api/relay-points/${pointId}/opening-hours`, week));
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
export async function setPointActive(pointId: string, active: boolean) {
  return data(await axios.patch(`/api/relay-points/${pointId}/active`, { active }));
}
export async function deposit(body: { trackingNumber: string; relayPointId: string; driverId: string; verificationMethod: string; verificationReference?: string }) {
  return data(await axios.post("/api/handovers/deposit", body));
}
export async function pickup(body: { trackingNumber: string; relayPointId: string; recipientOtp: string }) {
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
