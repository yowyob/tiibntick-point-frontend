import { NextRequest, NextResponse } from "next/server";
import type { PickupRequest, RelayParcelEntry } from "@/types/relayPoint";
import { coreFetch } from "@/lib/bff/coreBackend";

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

    const deposits = await coreFetch<RelayDepositDTO[]>(
      `/api/relay-deposits/relay-point/${body.relayPointId}`,
    );
    const deposit = deposits.find((d) => d.packetId === body.trackingNumber);
    if (!deposit) {
      return NextResponse.json(
        { success: false, error: "Colis introuvable à ce point relais" },
        { status: 404 }
      );
    }

    const retrieved = await coreFetch<RelayDepositDTO>(
      `/api/relay-deposits/${deposit.id}/retrieve?otpCode=${encodeURIComponent(body.recipientOtp)}`,
      { method: "PATCH" },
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
    const message = error instanceof Error ? error.message : "Retrait impossible";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
