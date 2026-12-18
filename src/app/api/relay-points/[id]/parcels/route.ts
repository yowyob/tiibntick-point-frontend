import { NextResponse } from "next/server";
import { verifyRelayToken } from "@/lib/jwt";
import {
  getRelayPointById,
  getNotificationsForRelay,
  findRelayPointManager,
} from "@/lib/relayData";
import { cookies } from "next/headers";
import { coreFetch } from "@/lib/bff/coreBackend";
import type { RelayParcelEntry, ParcelHubStatus } from "@/types/relayPoint";

// Real backend: RelayDepositController (coreBackend/tnt-go-freelancer-point-back-core).
// NB: RelayDeposit is marked @Deprecated server-side ("temporary GOFP product mirror
// — prefer HubPackageEntry + delivery lifecycle"), and its shape is narrower than the
// mock RelayParcelEntry: no human-readable tracking number (only a packetId UUID, used
// here as a stand-in) and only 2 statuses (DELIVERED/RETRIEVED) instead of 4. Masked
// recipient name/phone aren't available from this endpoint at all — left blank rather
// than fabricated. See RemindContexte.md "Cartographie complète GOFP".
interface RelayDepositDTO {
  id: string;
  packetId: string;
  clientId: string;
  relayPointId: string;
  status: "DELIVERED" | "RETRIEVED";
  createdAt: string;
  retrievedAt?: string;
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
  };
}

async function getOwnerRelayId(
  relayPointId: string
): Promise<boolean> {
  const token = cookies().get("relay_auth_token")?.value;
  if (!token) return false;
  try {
    const payload = await verifyRelayToken(token);
    const manager = findRelayPointManager({ phone: payload.phone });
    if (!manager) return false;
    return manager.managedRelayPointIds.includes(relayPointId);
  } catch {
    return false;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const point = getRelayPointById(params.id);
  if (!point) {
    return NextResponse.json(
      { success: false, error: "Point relais introuvable" },
      { status: 404 }
    );
  }

  const isOwner = await getOwnerRelayId(params.id);
  if (!isOwner) {
    return NextResponse.json(
      { success: false, error: "Accès non autorisé" },
      { status: 403 }
    );
  }

  try {
    const deposits = await coreFetch<RelayDepositDTO[]>(
      `/api/relay-deposits/relay-point/${params.id}`,
    );
    return NextResponse.json({ success: true, data: deposits.map(toParcelEntry) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur interne";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
