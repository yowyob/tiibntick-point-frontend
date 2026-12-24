import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import { currentRelayPoint, ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Colis attendus : ceux que le point relais doit recevoir et n'a pas encore reçus
 * (`GET /api/v1/gofp/relay-point-profiles/mine/expected-parcels`). Le Core répond pour le point COURANT de la session
 * (l'antenne du jeton) : pour un autre point du propriétaire, il faut d'abord y passer (changement de contexte) ; sinon 409.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    const point = await ownedRelayPoint(request, params.id);
    if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const current = await currentRelayPoint(authorization);
    if (current?.id !== point.id) {
      return NextResponse.json(
        { success: false, code: "NOT_CURRENT_POINT", error: "Passez d'abord à ce point relais pour voir ses colis attendus" },
        { status: 409 },
      );
    }
    const expected = await coreFetch<unknown[]>("/api/v1/gofp/relay-point-profiles/mine/expected-parcels", { authorization });
    return NextResponse.json({ success: true, data: expected ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
