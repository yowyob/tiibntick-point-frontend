import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Ouvrir ou mettre en pause son point relais : `PATCH /api/v1/gofp/relay-point-profiles/{id}/active?active=`.
 * Un point en pause n'est plus proposé aux expéditeurs ; il n'est proposé qu'une fois approuvé.
 */
export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.active !== "boolean") {
    return NextResponse.json({ success: false, error: "Le champ 'active' est requis" }, { status: 400 });
  }
  try {
    const point = await ownedRelayPoint(request, params.id);
    if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const saved = await coreFetch(`/api/v1/gofp/relay-point-profiles/${point.id}/active?active=${body.active}`, {
      method: "PATCH",
      authorization,
    });
    return NextResponse.json({ success: true, data: saved });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
