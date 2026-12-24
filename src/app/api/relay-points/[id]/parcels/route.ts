import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";
import type { RelayParcelEntry, ParcelHubStatus } from "@/types/relayPoint";

/**
 * Colis au point relais (stock) : `GET /api/relay-deposits/relay-point/{id}` du Core, réservé au propriétaire du point
 * (le Core le vérifie aussi). Un dépôt n'a pas de numéro de suivi lisible : l'identifiant du colis en tient lieu, et le
 * nom et le téléphone du destinataire ne sont pas donnés par ce point d'accès (laissés vides, jamais inventés).
 */
interface RelayDepositDTO {
  id: string;
  packetId: string;
  relayPointId: string;
  status: "DELIVERED" | "RETRIEVED";
  createdAt: string;
  retrievedAt?: string;
  storageFee?: number | null;
  penaltyFee?: number | null;
  currency?: string | null;
}

function toParcelEntry(deposit: RelayDepositDTO): RelayParcelEntry {
  const status: ParcelHubStatus = deposit.status === "RETRIEVED" ? "PICKED_UP_FROM_HUB" : "AT_HUB";
  return {
    trackingNumber: deposit.packetId,
    relayPointId: deposit.relayPointId,
    status,
    depositedAt: deposit.createdAt,
    pickedUpAt: deposit.retrievedAt,
    maskedRecipientName: "",
    maskedRecipientPhone: "",
    ...(deposit.storageFee != null ? { storageFee: deposit.storageFee } : {}),
    ...(deposit.penaltyFee != null ? { penaltyFee: deposit.penaltyFee } : {}),
    ...(deposit.currency ? { currency: deposit.currency } : {}),
  };
}

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!forwardedAuth(request)) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    const point = await ownedRelayPoint(request, params.id);
    if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const deposits = await coreFetch<RelayDepositDTO[]>(`/api/relay-deposits/relay-point/${point.id}`, {
      authorization: forwardedAuth(request),
    });
    return NextResponse.json({ success: true, data: (deposits ?? []).map(toParcelEntry) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
