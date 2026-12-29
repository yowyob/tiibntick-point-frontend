import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";
import { ownedRelayPoint } from "@/lib/bff/mine";
import { MAX_QUERY_CHARS, normalizeCouriers } from "@/lib/courierSearch";

/**
 * Le guichet cherche le livreur qui vient ensuite, pour lui envoyer le code de sortie :
 * `GET <Core>/api/v1/parcel-codes/couriers/search?relayPointId=&q=` (3 caractères au moins, ou un numéro complet ; le Core répond 400
 * SEARCH_TOO_SHORT sinon, relayé tel quel). Le Core vérifie la permission `delivery:relay-handoff` sur ce point.
 * La réponse est réduite aux champs permis (identifiant, nom, photo https, disponibilité, note) : jamais de téléphone ni d'e-mail,
 * même si le Core en laissait passer un. Le texte cherché (un nom, un numéro) n'est ni journalisé ni gardé, la réponse n'est jamais en cache.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { id } = await props.params;
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length > MAX_QUERY_CHARS) return noStoreJson({ message: "Requête invalide" }, 400);
  try {
    const point = await ownedRelayPoint(request, id);
    if (!point) return noStoreJson({ message: "Accès non autorisé" }, 403);
    const relayPointId = point.coreRelayPointId ?? point.id;
    const found = await coreFetch<unknown>(
      `/api/v1/parcel-codes/couriers/search?relayPointId=${encodeURIComponent(relayPointId)}&q=${encodeURIComponent(q)}`,
      { authorization: session.authorization },
    );
    return noStoreJson(normalizeCouriers(found));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
