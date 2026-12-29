import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, isUuid, needSession, noStoreJson } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Les codes que détient le guichet pour un colis : le code de DÉPÔT quand le colis arrive ici, le code de SORTIE quand il est
 * stocké ici et n'est pas à destination. Jamais gardés en cache, jamais écrits dans un journal. Le Core vérifie la permission
 * `delivery:relay-handoff` et l'identité du guichetier.
 *
 *   POST  → POST /api/relay-handovers/codes?relayPointId&packetId              crée les codes (idempotent) ; la réponse porte `issuedNow`
 *   GET   → GET  /api/relay-handovers/codes?relayPointId&packetId&issue=false  relit sans rien écrire (un code absent vaut null)
 *
 * Le GET du BFF ne laisse jamais le Core créer un code en lisant : l'émission est une action explicite (le POST).
 */
export const dynamic = "force-dynamic";

async function forward(method: "GET" | "POST", request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const params = await props.params;
  const packetId = request.nextUrl.searchParams.get("packetId") ?? "";
  if (!isUuid(packetId)) return noStoreJson({ message: "Colis invalide" }, 400);
  try {
    const point = await ownedRelayPoint(request, params.id);
    if (!point) return noStoreJson({ message: "Accès non autorisé" }, 403);
    const relayPointId = point.coreRelayPointId ?? point.id;
    const query = `relayPointId=${encodeURIComponent(relayPointId)}&packetId=${encodeURIComponent(packetId)}`;
    const codes = await coreFetch<unknown>(`/api/relay-handovers/codes?${query}${method === "GET" ? "&issue=false" : ""}`, { method, authorization: session.authorization });
    return noStoreJson(codes);
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export const GET = (request: NextRequest, props: { params: Promise<{ id: string }> }) => forward("GET", request, props);
export const POST = (request: NextRequest, props: { params: Promise<{ id: string }> }) => forward("POST", request, props);
