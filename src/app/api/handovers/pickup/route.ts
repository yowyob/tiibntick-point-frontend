import { NextRequest, NextResponse } from "next/server";
import type { PickupRequest, RelayParcelEntry } from "@/types/relayPoint";
import { CoreBackendError, coreErrorResponse, coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";

// Real backend: RelayDepositController. No "pickup by tracking number" endpoint
// exists directly — trackingNumber is mapped to packetId (see
// ../../relay-points/[id]/parcels/route.ts), so this looks the deposit up by
// relay point first, then retrieves it by its real id. See RemindContexte.md
// "Cartographie complète GOFP".
interface RelayDepositDTO {
  id: string;
  packetId: string;
  clientId: string;
  relayPointId: string;
  status: "DELIVERED" | "RETRIEVED";
  createdAt: string;
  retrievedAt?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as PickupRequest;
    if (!body.trackingNumber || !body.relayPointId || !body.recipientOtp) {
      return NextResponse.json(
        { success: false, error: "Champs obligatoires manquants" },
        { status: 400 }
      );
    }

    const authorization = forwardedAuth(request);
    if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié", message: "Connexion requise" }, { status: 401 });
    const deposits = await coreFetch<RelayDepositDTO[]>(
      `/api/relay-deposits/relay-point/${body.relayPointId}`,
      { authorization },
    );
    const deposit = deposits.find((d) => d.packetId === body.trackingNumber);
    if (!deposit) {
      return NextResponse.json(
        { success: false, error: "Colis introuvable à ce point relais" },
        { status: 404 }
      );
    }

    const retrieved = await coreFetch<RelayDepositDTO>(
      `/api/relay-deposits/${deposit.id}/retrieve`,
      // The code goes in the body: a query string ends up in the Core's access logs and in proxies.
      { method: "PATCH", authorization, body: JSON.stringify({ otpCode: body.recipientOtp, ...(typeof body.overrideReason === "string" && body.overrideReason.trim().length >= 3 ? { overrideReason: body.overrideReason.trim().slice(0, 500) } : {}) }) },
    );

    const parcel: RelayParcelEntry = {
      trackingNumber: retrieved.packetId,
      relayPointId: retrieved.relayPointId,
      status: "PICKED_UP_FROM_HUB",
      depositedAt: retrieved.createdAt,
      pickedUpAt: retrieved.retrievedAt,
      maskedRecipientName: "",
      maskedRecipientPhone: "",
    };
    return NextResponse.json({ success: true, data: parcel });
  } catch (error) {
    // Le refus du Core garde son statut et son code (400 INVALID_HANDOVER_CODE, 429 HANDOVER_CODE_BLOCKED, 409 NOT_DESTINATION_RELAY,
    // 403 IDENTITY_REQUIRED…) : l'écran les traduit, rien n'est rejoué ici.
    if (error instanceof CoreBackendError) return coreErrorResponse(error);
    // Pas de réponse du Core (réseau, délai) : 502, pour que l'écran dise « service injoignable » et non « code refusé ».
    console.error("pickup: Core unreachable");
    return NextResponse.json({ success: false, error: "Service injoignable" }, { status: 502 });
  }
}
