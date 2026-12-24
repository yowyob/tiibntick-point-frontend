import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Candidatures des livreurs à un envoi du point. Le Core réserve cette lecture à ceux qui ont le droit de choisir
 * (`relay-point-shipment:select`) et refuse un envoi qui n'est pas celui du propriétaire du point.
 */
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string; announcementId: string }> }
) {
  const params = await props.params;
  if (!UUID.test(params.announcementId)) return NextResponse.json({ success: false, error: "Envoi introuvable" }, { status: 404 });
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const responses = await coreFetch<unknown[]>(
      `/api/v1/gofp/relay-point-profiles/mine/shipments/${params.announcementId}/responses`,
      { authorization: guard.authorization },
    );
    return NextResponse.json({ success: true, data: responses ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
