import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/** Mon statut (sanction, identité vérifiée) : `/api/me/account` → `<Core>/api/v1/users/me`, relayé tel quel et jamais gardé en cache. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  try {
    return noStoreJson(await coreFetch<unknown>("/api/v1/users/me", { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
