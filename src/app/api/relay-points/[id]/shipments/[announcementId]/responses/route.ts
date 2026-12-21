import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { ownedShipment } from "@/lib/bff/mine";

/** Candidatures des livreurs à un envoi du propriétaire (le Core réserve aussi cette lecture au propriétaire de l'annonce). */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: { id: string; announcementId: string } }) {
  try {
    const guard = await ownedShipment(request, params.id, params.announcementId);
    if (guard instanceof NextResponse) return guard;
    const responses = await coreFetch<unknown[]>(`/api/announcements/${encodeURIComponent(params.announcementId)}/subscriptions`, { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: responses ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
