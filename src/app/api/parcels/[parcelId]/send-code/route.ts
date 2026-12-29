import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, isUuid, needSession, noStoreJson } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Envoi d'un code par le guichet : `POST <Core>/api/v1/parcel-codes/{id}/send` avec `{kind: DEPOSIT|EXIT, toUserId, fromRelayPointId,
 * remoteAcknowledged}`. Le BFF n'envoie le code que si le guichet a confirmé l'avertissement (le Core le refuse aussi, 409
 * REMOTE_SEND_NOT_ACKNOWLEDGED) et seulement depuis un point qui appartient à la personne.
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, props: { params: Promise<{ parcelId: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { parcelId } = await props.params;
  const input = (await request.json().catch(() => null)) as { kind?: string; toUserId?: string; relayPointId?: string; remoteAcknowledged?: boolean } | null;
  if (!isUuid(parcelId) || !input || !["DEPOSIT", "EXIT"].includes(input.kind ?? "") || !isUuid(input.toUserId ?? "") || !input.relayPointId) {
    return noStoreJson({ message: "Requête invalide" }, 400);
  }
  try {
    const point = await ownedRelayPoint(request, input.relayPointId);
    if (!point) return noStoreJson({ message: "Accès non autorisé" }, 403);
    const sent = await coreFetch<unknown>(`/api/v1/parcel-codes/${parcelId}/send`, {
      method: "POST",
      authorization: session.authorization,
      body: JSON.stringify({ kind: input.kind, toUserId: input.toUserId, fromRelayPointId: point.coreRelayPointId ?? point.id, remoteAcknowledged: input.remoteAcknowledged === true }),
    });
    return noStoreJson(sent, 201);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
