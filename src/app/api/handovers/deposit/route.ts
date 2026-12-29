import { NextRequest, NextResponse } from "next/server";
import type { DepositRequest, RelayParcelEntry } from "@/types/relayPoint";
import { CoreBackendError, coreErrorResponse, coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import { flattenAnnouncement } from "@/lib/addressMapping";

// Real backend: no manual "deposit" endpoint exists — RelayDepositUseCase.
// createRelayDeposit only runs as a side effect of
// PATCH /api/v1/deliveries/{id}/status when status=DELIVERED and a
// relayPointId is given (GofpDeliveryController). There is also no
// human-readable tracking number anywhere in the Core (only UUIDs) — per
// product decision (2026-11-12, see RemindContexte.md), `trackingNumber`
// here IS the real delivery UUID (what a QR code should encode), not a
// formatted code. clientId is required by the status DTO but not known to
// the driver's form, so it's resolved server-side: delivery -> announcement
// -> clientId.
interface DeliveryDTO {
  id: string;
  announcementId: string;
  status: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as DepositRequest;
    if (!body.trackingNumber || !body.relayPointId || !body.driverId) {
      return NextResponse.json(
        { success: false, error: "Champs obligatoires manquants" },
        { status: 400 }
      );
    }

    const authorization = forwardedAuth(request);
    if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié", message: "Connexion requise" }, { status: 401 });
    const deliveryId = body.trackingNumber;

    const delivery = await coreFetch<DeliveryDTO>(`/api/v1/deliveries/${deliveryId}`, {
      authorization,
    });
    const announcement = await coreFetch<ReturnType<typeof flattenAnnouncement>>(
      `/api/announcements/${delivery.announcementId}`,
      { authorization },
    );
    const clientId = (announcement as any).clientId;
    if (!clientId) {
      return NextResponse.json(
        { success: false, error: "Client introuvable pour cette livraison" },
        { status: 400 }
      );
    }

    const updated = await coreFetch<DeliveryDTO>(`/api/v1/deliveries/${deliveryId}/status`, {
      method: "PATCH",
      authorization,
      body: JSON.stringify({
        status: "DELIVERED",
        relayPointId: body.relayPointId,
        clientId,
        storageFee: 0,
      }),
    });

    const parcel: RelayParcelEntry = {
      trackingNumber: deliveryId,
      relayPointId: body.relayPointId,
      status: "AT_HUB",
      depositedAt: new Date().toISOString(),
      maskedRecipientName: "",
      maskedRecipientPhone: "",
    };
    return NextResponse.json({ success: true, data: parcel });
  } catch (error) {
    if (error instanceof CoreBackendError) return coreErrorResponse(error);
    const message =
      error instanceof Error
        ? error.message
        : "Dépôt impossible — colis introuvable, statut invalide ou point plein";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
