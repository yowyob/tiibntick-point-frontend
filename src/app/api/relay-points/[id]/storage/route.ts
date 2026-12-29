import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Fin de garde et rappels des colis déposés à CE point (`GET /api/relay-deposits/relay-point/{id}/storage`). Le Core vérifie
 * `relay-point:read` (propriétaire ou personnel) ; ce BFF vérifie en plus que le point est à l'appelant. La réponse ne porte aucun
 * contact et n'est jamais gardée en cache.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const params = await props.params;
  try {
    const point = await ownedRelayPoint(request, params.id);
    if (!point) return noStoreJson({ message: "Accès non autorisé" }, 403);
    const relayPointId = point.coreRelayPointId ?? point.id;
    const entries = await coreFetch<unknown[]>(`/api/relay-deposits/relay-point/${encodeURIComponent(relayPointId)}/storage`, { authorization: session.authorization });
    return noStoreJson(entries ?? []);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
