import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/** Le fichier d'une demande d'export acceptée : `/api/me/data-requests/{id}/export` → `<Core>/api/v1/users/me/data-requests/{id}/export`. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { id } = await context.params;
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) return noStoreJson({ message: "Identifiant invalide" }, 400);
  try {
    return noStoreJson(await coreFetch<unknown>(`/api/v1/users/me/data-requests/${id}/export`, { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
