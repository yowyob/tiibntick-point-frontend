import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, isUuid, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/** Les personnes avec qui parler d'un colis : `/api/parcels/{id}/parties` → `<Core>/api/v1/parcel-codes/{id}/parties` (id du besoin ou de la livraison). */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ parcelId: string }> }) {
  const session = needSession(request);
  if ("status" in session) return session;
  const { parcelId } = await props.params;
  if (!isUuid(parcelId)) return noStoreJson({ message: "Colis invalide" }, 400);
  try {
    return noStoreJson(await coreFetch<unknown>(`/api/v1/parcel-codes/${parcelId}/parties`, { authorization: session.authorization }));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
