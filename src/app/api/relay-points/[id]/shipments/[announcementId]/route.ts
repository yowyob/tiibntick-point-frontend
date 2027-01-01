import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Retirer un envoi publié par le point, tant qu'aucun livreur n'est choisi. Seul un envoi de la liste du point est
 * concerné (jamais une annonce quelconque du propriétaire) ; le Core vérifie en plus que l'appelant en est le client.
 */
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINE = "/api/v1/gofp/relay-point-profiles/mine/shipments";

export async function DELETE(request: NextRequest, props: { params: Promise<{ id: string; announcementId: string }> }) {
  const params = await props.params;
  if (!UUID.test(params.announcementId)) return NextResponse.json({ success: false, error: "Envoi introuvable" }, { status: 404 });
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const mine = (await coreFetch<{ id?: string; status?: string; assignedFreelancerId?: string | null; assignedDeliveryPersonId?: string | null }[]>(MINE, { authorization: guard.authorization })) ?? [];
    const shipment = mine.find((s) => s.id === params.announcementId);
    if (!shipment) return NextResponse.json({ success: false, error: "Envoi introuvable" }, { status: 404 });
    if (shipment.status !== "PUBLISHED" || shipment.assignedFreelancerId || shipment.assignedDeliveryPersonId) {
      return NextResponse.json({ success: false, code: "NOT_WITHDRAWABLE", error: "Cet envoi a déjà un livreur ou n'est plus au stade de publication : il ne peut plus être retiré ici." }, { status: 409 });
    }
    await coreFetch<unknown>(`/api/announcements/${params.announcementId}`, { method: "DELETE", authorization: guard.authorization });
    return NextResponse.json({ success: true, data: { id: params.announcementId } });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
