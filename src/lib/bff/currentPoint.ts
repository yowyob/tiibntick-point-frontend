// Server-only: les lectures et écritures « du point courant » (horaires, fermetures…) ne valent que pour le point de la
// session ; un autre point du même propriétaire demande d'abord un changement de contexte (409 NOT_CURRENT_POINT).
import { NextRequest, NextResponse } from "next/server";
import { forwardedAuth } from "@/lib/bff/coreBackend";
import { currentRelayPoint, ownedRelayPoint } from "@/lib/bff/mine";

export async function guardedCurrentPoint(request: NextRequest, id: string): Promise<{ response: NextResponse } | { authorization: string }> {
  const authorization = forwardedAuth(request);
  if (!authorization) return { response: NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 }) };
  const point = await ownedRelayPoint(request, id);
  if (!point) return { response: NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 }) };
  const current = await currentRelayPoint(authorization);
  if (current?.id !== point.id) {
    return { response: NextResponse.json({ success: false, code: "NOT_CURRENT_POINT", error: "Passez d'abord à ce point relais" }, { status: 409 }) };
  }
  return { authorization };
}
