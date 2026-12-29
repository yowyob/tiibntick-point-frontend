import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/**
 * Fin de garde et rappels des colis déposés à TOUS les points de la personne (`GET /api/relay-deposits/mine/storage`). Le Core ne
 * répond que pour les points de l'appelant ; aucun contact dans la réponse, jamais gardée en cache.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  try {
    const entries = await coreFetch<unknown[]>("/api/relay-deposits/mine/storage", { authorization: session.authorization });
    return noStoreJson(entries ?? []);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
