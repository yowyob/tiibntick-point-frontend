import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Choix payé d'un livreur : `challenge` crée l'intention de paiement, `confirm` la confirme puis élit le livreur. Le Core
 * réserve ce choix au propriétaire et aux gestionnaires du point et le fait au nom du propriétaire : c'est lui qui reçoit
 * le code de confirmation du paiement.
 */
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string; announcementId: string; responseId: string; step: string }> }
) {
  const params = await props.params;
  if ((params.step !== "challenge" && params.step !== "confirm") || !UUID.test(params.responseId) || !UUID.test(params.announcementId)) {
    return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  }
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const body = await request.text();
    const result = await coreFetch<unknown>(
      `/api/v1/gofp/relay-point-profiles/mine/shipments/${params.announcementId}/responses/${params.responseId}/selection/${params.step}`,
      { method: "POST", body: body || "{}", authorization: guard.authorization },
    );
    // the Core answers the selection itself (not wrapped): the client reads it as is
    return NextResponse.json(result ?? {});
  } catch (error) {
    return coreErrorResponse(error);
  }
}
