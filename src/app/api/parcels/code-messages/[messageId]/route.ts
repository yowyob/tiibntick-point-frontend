import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, isUuid, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/**
 * Révéler le code d'un message CODE : `GET <Core>/api/v1/parcel-codes/messages/{messageId}` → `{messageId, deliveryId, kind, state, code|null}`.
 * `no-store` : le code n'est jamais gardé par un cache, ni écrit dans un journal ; `state: DONE` = étape terminée, code absent.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ messageId: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { messageId } = await props.params;
  if (!isUuid(messageId)) return noStoreJson({ message: "Message invalide" }, 400);
  try {
    return noStoreJson(await coreFetch<unknown>(`/api/v1/parcel-codes/messages/${messageId}`, { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
