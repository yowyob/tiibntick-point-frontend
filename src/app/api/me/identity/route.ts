import { NextRequest } from "next/server";
import { coreErrorResponse, coreFetch, coreFetchMultipart, needSession, noStoreJson } from "@/lib/bff/coreBackend";

/**
 * Envoi de la pièce d'identité : le fichier est déposé en PRIVÉ (`POST /api/v1/media/evidence?public=false`), puis soumis
 * (`POST /api/v1/kyc/submit?actorType=`) avec la référence `evidence:<fileId>`. L'administration la lit par URL signée.
 */
export const dynamic = "force-dynamic";

const DOCUMENT_TYPES = ["NATIONAL_ID", "PASSPORT", "DRIVING_LICENSE", "RESIDENCE_PERMIT"];
// Un gestionnaire de point relais est un RELAY_OPERATOR pour le Core (ActorKycService accepte aussi FREELANCER et PERMANENT_DELIVERER).
const ACTOR_TYPES = ["RELAY_OPERATOR", "FREELANCER", "PERMANENT_DELIVERER"];
const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const session = needSession(request);
  if ("status" in session) return session;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const documentType = String(form?.get("documentType") ?? "");
  const actorType = String(form?.get("actorType") ?? "RELAY_OPERATOR");
  if (!(file instanceof File) || file.size === 0) return noStoreJson({ message: "Fichier manquant" }, 400);
  if (file.size > MAX_BYTES) return noStoreJson({ message: "Fichier trop lourd" }, 413);
  if (!DOCUMENT_TYPES.includes(documentType) || !ACTOR_TYPES.includes(actorType)) return noStoreJson({ message: "Type invalide" }, 400);
  try {
    const upload = new FormData();
    upload.append("file", file);
    const uploaded = await coreFetchMultipart<{ fileId?: string; data?: { fileId?: string } }>(
      `/api/v1/media/evidence?documentType=${documentType}&public=false`,
      upload,
      { authorization: session.authorization },
    );
    const fileId = uploaded?.fileId ?? uploaded?.data?.fileId;
    if (!fileId) return noStoreJson({ message: "Le dépôt de la pièce n'a pas renvoyé d'identifiant." }, 502);
    await coreFetch<unknown>(`/api/v1/kyc/submit?actorType=${actorType}`, {
      method: "POST",
      authorization: session.authorization,
      body: JSON.stringify({ documentUrl: `evidence:${fileId}`, documentType }),
    });
    return noStoreJson({ submitted: true }, 202);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
