import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { ownedShipment } from "@/lib/bff/mine";

/**
 * Choix payé d'un livreur : `challenge` crée l'intention de paiement, `confirm` la confirme puis élit le livreur. Seul
 * le propriétaire de l'envoi passe ; le Core refuse en outre toute élection qui n'est pas la sienne.
 */
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: { id: string; announcementId: string; responseId: string; step: string } }) {
  if ((params.step !== "challenge" && params.step !== "confirm") || !UUID.test(params.responseId)) {
    return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  }
  try {
    const guard = await ownedShipment(request, params.id, params.announcementId);
    if (guard instanceof NextResponse) return guard;
    const body = await request.text();
    const result = await coreFetch<unknown>(
      `/api/announcements/${encodeURIComponent(params.announcementId)}/responses/${params.responseId}/selection/${params.step}`,
      { method: "POST", body: body || "{}", authorization: guard.authorization },
    );
    // the Core answers the selection itself (not wrapped): the client reads it as is
    return NextResponse.json(result ?? {});
  } catch (error) {
    return coreErrorResponse(error);
  }
}
