import axios from "@/lib/axios";
import type { RelayPoint } from "@/types/relayPoint";
import type { SelectionChallenge, SelectionMode, Shipment, ShipmentResponse } from "@/types/shipments";

/** Envois du point relais : tout passe par le BFF, qui ne relaie que les envois du propriétaire connecté. */
const data = <T,>(res: { data: { data: T } }): T => res.data.data;
const base = (pointId: string) => `/api/relay-points/${pointId}/shipments`;
const str = (v: unknown) => (v == null || v === "" ? undefined : String(v));
const num = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

export function toShipment(a: Record<string, unknown>): Shipment {
  return {
    id: String(a.id ?? ""),
    title: String(a.title ?? ""),
    status: String(a.status ?? ""),
    pricingMode: str(a.pricingMode),
    amount: num(a.amount) ?? null,
    currency: str(a.currency) ?? null,
    createdAt: str(a.createdAt),
    trackingCode: str(a.trackingCode) ?? null,
    recipientFirstName: str(a.recipientFirstName), recipientLastName: str(a.recipientLastName),
    shipperFirstName: str(a.shipperFirstName), shipperLastName: str(a.shipperLastName),
    deliveryAddress: (a.deliveryAddress as Shipment["deliveryAddress"]) ?? null,
    assignedFreelancerId: str(a.assignedFreelancerId ?? a.assignedDeliveryPersonId) ?? null,
    destinationRelayPointId: str(a.destinationRelayPointId) ?? null,
  };
}

export async function listShipments(pointId: string): Promise<Shipment[]> {
  return (data<Record<string, unknown>[]>(await axios.get(base(pointId))) ?? []).map(toShipment);
}

export type ShipmentMode = "QUOTE" | "GO";
/** `driverId` (prix fixe seulement) : l'envoi est confié d'emblée à ce livreur du point, la livraison est créée (D-423). */
export async function createShipment(pointId: string, mode: ShipmentMode, payload: Record<string, unknown>, driverId?: string): Promise<{ id?: string; announcementId?: string; trackingCode?: string }> {
  return data(await axios.post(base(pointId), { mode, ...payload, ...(driverId ? { driverId } : {}) }));
}

export type DispatchAvailability = "AVAILABLE" | "BUSY" | "PAUSED";
export interface DispatchDriver { id: string; firstName: string; lastName: string; rating: number | null; totalDeliveries?: number; availability: DispatchAvailability }

/** Livreurs du point et leur disponibilité ; vide si le rôle de l'appelant ne permet pas d'affecter (le Core refuse). */
export async function listDispatchDrivers(pointId: string): Promise<DispatchDriver[]> {
  const raw = data<Record<string, unknown>[]>(await axios.get(`${base(pointId)}/drivers`)) ?? [];
  return raw.map((d) => ({
    id: String(d.id ?? ""), firstName: String(d.firstName ?? ""), lastName: String(d.lastName ?? ""),
    rating: num(d.rating) ?? null, totalDeliveries: num(d.totalDeliveries),
    availability: d.availability === "BUSY" || d.availability === "PAUSED" ? d.availability : "AVAILABLE",
  }));
}

export async function withdrawShipment(pointId: string, announcementId: string): Promise<void> {
  await axios.delete(`${base(pointId)}/${announcementId}`);
}

export async function listResponses(pointId: string, announcementId: string): Promise<ShipmentResponse[]> {
  const raw = data<Record<string, unknown>[]>(await axios.get(`${base(pointId)}/${announcementId}/responses`)) ?? [];
  return raw.map((s) => ({
    subscriptionId: String(s.subscriptionId ?? s.id ?? ""),
    freelancerId: String(s.freelancerId ?? s.deliveryPersonId ?? ""),
    firstName: String(s.firstName ?? ""), lastName: String(s.lastName ?? ""),
    rating: num(s.rating) ?? null,
    totalDeliveries: num(s.totalDeliveries ?? s.deliveredCount),
    vehicleType: str(s.vehicleType),
    proposedAmount: num(s.proposedAmount ?? s.proposedPrice) ?? null,
    currency: String(s.currency ?? s.proposedCurrency ?? "XAF"),
    message: String(s.message ?? s.note ?? ""),
    status: String(s.status ?? ""),
  }));
}

const selection = (pointId: string, announcementId: string, responseId: string, step: "challenge" | "confirm") =>
  `${base(pointId)}/${announcementId}/responses/${responseId}/selection/${step}`;
const mode = (v: unknown): SelectionMode => { const m = String(v ?? "").toUpperCase(); return m === "CASH" || m === "FUND" ? m : "ESCROW"; };

/** Début du choix d'un livreur : le prix est sécurisé (le Kernel envoie un code) avant l'élection. */
export async function startSelection(pointId: string, announcementId: string, responseId: string): Promise<SelectionChallenge> {
  const d = (await axios.post(selection(pointId, announcementId, responseId, "challenge"), {})).data ?? {};
  return {
    intentId: String(d.intentId ?? ""), mode: mode(d.paymentMode), amount: Number(d.amount ?? 0), currency: d.currency ?? "XAF",
    platformShare: num(d.platformShare), courierShare: num(d.courierShare), challengeToken: d.challengeToken ?? undefined, codePreview: d.codePreview ?? undefined,
    guarantee: d.guaranteeChallengeToken ? { amount: Number(d.guaranteeAmount ?? d.amount ?? 0), challengeToken: String(d.guaranteeChallengeToken), codePreview: d.guaranteeCodePreview ?? undefined } : undefined,
  };
}

export async function confirmSelection(pointId: string, announcementId: string, responseId: string, input: { intentId: string; challengeToken?: string; code?: string; guaranteeChallengeToken?: string; guaranteeCode?: string }) {
  const d = (await axios.post(selection(pointId, announcementId, responseId, "confirm"), {
    intentId: input.intentId, challengeToken: input.challengeToken || undefined, code: input.code || undefined,
    guaranteeChallengeToken: input.guaranteeChallengeToken || undefined, guaranteeCode: input.guaranteeCode || undefined,
  })).data ?? {};
  return { deliveryId: String(d.deliveryId ?? ""), paymentStatus: String(d.paymentStatus ?? ""), guaranteeStatus: str(d.guaranteeStatus) };
}

/** Points relais proches d'une position (pour choisir une destination « point relais »). */
export async function nearbyRelayPoints(lat: number, lon: number): Promise<(RelayPoint & { distanceKm: number })[]> {
  const res = await axios.get("/api/relay-points", { params: { latitude: lat, longitude: lon, radiusKm: 15 } });
  const d = res.data?.data ?? res.data;
  return Array.isArray(d) ? d : [];
}
