// Real backend: GofpRelayNotificationController (coreBackend/tnt-go-freelancer-point-back-core),
// added 2026-11-12 (see RemindContexte.md "Les 3 petits endpoints restants") —
// GET /api/v1/gofp/relay-point-profiles/{id}/notifications. The endpoint
// itself works, but a separate pre-existing Core bug (notifications.person_id
// FK still points at the legacy `persons` table, while real code writes
// coreFreelancerId there) means no notification can actually be inserted for
// a modern freelancer today — this route will legitimately return an empty
// list until that's fixed upstream (out of Point Relais scope, flagged to
// whoever owns GOFP as a whole).
import { NextResponse } from "next/server";
import { verifyRelayToken } from "@/lib/jwt";
import { findRelayPointManager } from "@/lib/relayData";
import { cookies } from "next/headers";
import { coreFetch } from "@/lib/bff/coreBackend";
import type { RelayNotification } from "@/types/relayPoint";

interface RelayNotificationDTO {
  id: string;
  type: string | null;
  title: string;
  message: string;
  read: boolean;
}

function toNotification(dto: RelayNotificationDTO): RelayNotification {
  return {
    id: dto.id,
    trackingNumber: "",
    // Backend's NotificationType enum doesn't match this union 1:1 — no
    // reliable mapping exists yet, default kept rather than fabricated.
    type: "PARCEL_ARRIVED_AT_HUB",
    message: dto.message,
    createdAt: "",
    read: dto.read,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const token = cookies().get("relay_auth_token")?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, error: "Non authentifié" },
      { status: 401 }
    );
  }

  try {
    const payload = await verifyRelayToken(token);
    const manager = findRelayPointManager({ phone: payload.phone });
    if (!manager || !manager.managedRelayPointIds.includes(params.id)) {
      return NextResponse.json(
        { success: false, error: "Accès refusé" },
        { status: 403 }
      );
    }
  } catch {
    return NextResponse.json(
      { success: false, error: "Token invalide" },
      { status: 401 }
    );
  }

  try {
    const notifications = await coreFetch<RelayNotificationDTO[]>(
      `/api/v1/gofp/relay-point-profiles/${params.id}/notifications`,
    );
    return NextResponse.json({ success: true, data: notifications.map(toNotification) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur interne";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
