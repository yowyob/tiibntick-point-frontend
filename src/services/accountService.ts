import apiClient from "@/lib/axios";
import { toMyAccount, type MyAccount } from "@/lib/account";

/**
 * Statut de la personne et identité vérifiée. Tout passe par le BFF de ce front, qui relaie au Core :
 *   GET  /api/me/account          → GET  /api/v1/users/me                 statut, motif, fin de suspension, identité
 *   POST /api/me/support-message  → POST /api/v1/users/me/support-message écrire au support, jamais bloqué même banni (5 messages / heure)
 *   GET|POST /api/me/data-requests → /api/v1/users/me/data-requests  demande d'export ou d'effacement de mes données (409 : une demande du même type attend déjà)
 *   GET  /api/me/data-requests/{id}/export → …/export             le fichier d'une demande d'export acceptée
 *   POST /api/me/identity         → POST /api/v1/media/evidence (privé) puis POST /api/v1/kyc/submit?actorType=…
 */
export async function getMyAccount(): Promise<MyAccount> {
  const res = await apiClient.get("/api/me/account");
  return toMyAccount(res.data);
}

/** Accepte la version des conditions d'utilisation exigée par le Core (`/api/me/terms` → `POST /api/v1/users/me/terms`). */
export async function acceptTerms(version: string): Promise<void> {
  const clean = version.trim();
  if (!clean || clean.length > 16 || /\s/.test(clean)) throw new Error("Version des conditions invalide.");
  await apiClient.post("/api/me/terms", { version: clean });
}

export async function sendSupportMessage(body: string): Promise<void> {
  await apiClient.post("/api/me/support-message", { body: body.trim() });
}

export type IdentityDocumentType = "NATIONAL_ID" | "PASSPORT" | "DRIVING_LICENSE" | "RESIDENCE_PERMIT";

export const IDENTITY_DOCUMENT_TYPES: IdentityDocumentType[] = ["NATIONAL_ID", "PASSPORT", "DRIVING_LICENSE", "RESIDENCE_PERMIT"];

/** La pièce est déposée dans le stockage privé du Kernel ; l'administration la lit par URL signée. */
export async function submitIdentityDocument(file: File, documentType: IdentityDocumentType, actorType: "RELAY_OPERATOR" | "FREELANCER" | "PERMANENT_DELIVERER" = "RELAY_OPERATOR"): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  form.append("documentType", documentType);
  form.append("actorType", actorType);
  await apiClient.post("/api/me/identity", form);
}

export type DataRequestKind = "EXPORT" | "ERASURE";

export interface DataRequest {
  id: string;
  kind: DataRequestKind;
  status: "PENDING" | "COMPLETED" | "REJECTED";
  requestedAt: string;
  dueAt: string;
  overdue: boolean;
  decisionNote?: string | null;
}

const unwrapData = <T,>(d: any): T => (d && typeof d === "object" && !Array.isArray(d) && "data" in d && d.data !== undefined ? d.data : d) as T;

export async function askDataRequest(kind: DataRequestKind): Promise<DataRequest> {
  const res = await apiClient.post("/api/me/data-requests", { kind });
  return unwrapData<DataRequest>(res.data);
}

export async function listMyDataRequests(): Promise<DataRequest[]> {
  const res = await apiClient.get("/api/me/data-requests");
  const data = unwrapData<DataRequest[]>(res.data);
  return Array.isArray(data) ? data : [];
}

/** Le fichier d'une demande d'export acceptée, en texte JSON prêt à enregistrer. */
export async function downloadMyExport(id: string): Promise<string> {
  const res = await apiClient.get(`/api/me/data-requests/${encodeURIComponent(id)}/export`);
  return typeof res.data === "string" ? res.data : JSON.stringify(res.data, null, 2);
}
