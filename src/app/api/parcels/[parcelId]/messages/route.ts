import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, isUuid, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/**
 * La messagerie du colis (chat commun, contexte PARCEL, id = id de la LIVRAISON), un fil par paire (`with` = l'autre personne) :
 * `/api/parcels/{deliveryId}/messages?with=` → `<Core>/api/v1/chat/PARCEL/{deliveryId}/messages?with=`.
 */
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ parcelId: string }> };

function target(request: NextRequest, parcelId: string): string | null {
  const peer = request.nextUrl.searchParams.get("with");
  if (!isUuid(parcelId) || (peer !== null && !isUuid(peer))) return null;
  return `/api/v1/chat/PARCEL/${parcelId}/messages${peer ? `?with=${peer}` : ""}`;
}

export async function GET(request: NextRequest, props: Ctx) {
  const session = needSession(request);
  if ("status" in session) return session;
  const path = target(request, (await props.params).parcelId);
  if (!path) return noStoreJson({ message: "Requête invalide" }, 400);
  try {
    return noStoreJson(await coreFetch<unknown>(path, { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest, props: Ctx) {
  const session = needSession(request);
  if ("status" in session) return session;
  const path = target(request, (await props.params).parcelId);
  if (!path) return noStoreJson({ message: "Requête invalide" }, 400);
  const input = (await request.json().catch(() => null)) as { content?: unknown; replyTo?: unknown; attachments?: unknown } | null;
  const content = typeof input?.content === "string" ? input.content : "";
  try {
    const created = await coreFetch<unknown>(path, {
      method: "POST",
      authorization: session.authorization,
      body: JSON.stringify({ content, ...(typeof input?.replyTo === "string" ? { replyTo: input.replyTo } : {}), ...(Array.isArray(input?.attachments) ? { attachments: input.attachments } : {}) }),
    });
    return noStoreJson(created, 201);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
