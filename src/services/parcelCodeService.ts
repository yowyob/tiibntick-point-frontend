import apiClient from "@/lib/axios";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { openAuthedEventStream } from "@/lib/authedEventStream";
import { normalizeCouriers, type CourierHit } from "@/lib/courierSearch";
import {
  normalizeParcelMessage,
  normalizeParties,
  normalizeRevealed,
  normalizeStepCodes,
  parseMessageEvent,
  type HandoverCodeKind,
  type ParcelMessage,
  type ParcelParties,
  type RevealedCode,
  type StepCodes,
} from "@/lib/parcelCodes";

/**
 * Codes de remise et messagerie du colis. Tout passe par le BFF de ce front, qui relaie au Core avec la session de la personne.
 * Aucune réponse de ce fichier n'est gardée : ni cache de lecture, ni stockage local, ni journal.
 *   POST /api/relay-points/{id}/handover-codes?packetId=   → POST /api/relay-handovers/codes   crée le code de dépôt / de sortie du guichet (idempotent)
 *   GET  /api/relay-points/{id}/handover-codes?packetId=   → GET  /api/relay-handovers/codes?issue=false   relit sans rien écrire
 *   GET  /api/relay-points/{id}/couriers/search?q=         → GET  /api/v1/parcel-codes/couriers/search?relayPointId=&q=   livreur suivant (code de sortie)
 *   GET  /api/parcels/{parcelId}/parties                   → GET  /api/v1/parcel-codes/{parcelId}/parties
 *   GET|POST /api/parcels/{deliveryId}/messages?with=      → GET|POST /api/v1/chat/PARCEL/{deliveryId}/messages?with=
 *   GET  /api/parcels/{deliveryId}/stream?with=            → SSE du chat commun
 *   POST /api/parcels/{parcelId}/send-code                 → POST /api/v1/parcel-codes/{parcelId}/send
 *   GET  /api/parcels/code-messages/{messageId}            → GET  /api/v1/parcel-codes/messages/{messageId}   (no-store)
 */
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** Relit les codes du guichet SANS rien écrire : un code qui n'a pas encore été créé vaut null. */
export async function getHandoverCodes(pointId: string, packetId: string): Promise<StepCodes> {
  const res = await apiClient.get(`/api/relay-points/${pointId}/handover-codes`, { params: { packetId }, ...NO_STORE });
  return normalizeStepCodes(res.data);
}

/** Crée les codes du guichet pour ce colis (idempotent : un code déjà créé n'est pas refait). `issuedNow` dit si CET appel en a créé un. */
export async function issueHandoverCodes(pointId: string, packetId: string): Promise<StepCodes> {
  const res = await apiClient.post(`/api/relay-points/${pointId}/handover-codes`, null, { params: { packetId }, ...NO_STORE });
  return normalizeStepCodes(res.data);
}

/**
 * Émission explicite puis relecture : crée les codes par POST, puis les lit par GET `issue=false`. Le code affiché vient de la
 * relecture ; le POST ne sert qu'à émettre et à savoir si le code vient d'être créé (`issuedNow`).
 */
export async function revealHandoverCodes(pointId: string, packetId: string): Promise<StepCodes> {
  const issued = await issueHandoverCodes(pointId, packetId);
  const codes = await getHandoverCodes(pointId, packetId);
  return { ...codes, issuedNow: issued.issuedNow };
}

export async function getParcelParties(parcelId: string): Promise<ParcelParties> {
  const res = await apiClient.get(`/api/parcels/${parcelId}/parties`, NO_STORE);
  return normalizeParties(res.data);
}

export interface SentCode {
  messageId: string;
  deliveryId: string;
  with: string;
  kind: HandoverCodeKind;
}

/** Le guichet cherche le livreur suivant par nom (3 caractères au moins) ou numéro complet ; jamais de téléphone dans la réponse. */
export async function searchCouriers(pointId: string, q: string, signal?: AbortSignal): Promise<CourierHit[]> {
  const res = await apiClient.get(`/api/relay-points/${pointId}/couriers/search`, { params: { q }, signal, ...NO_STORE });
  return normalizeCouriers(res.data);
}

export interface SendCodeInput {
  kind: "DEPOSIT" | "EXIT";
  toUserId: string;
  /** Le point relais (identifiant de ce front) depuis lequel le guichet envoie. */
  relayPointId: string;
  /** Le guichet a lu l'avertissement et confirmé : le Core refuse l'envoi sinon (409 REMOTE_SEND_NOT_ACKNOWLEDGED). */
  remoteAcknowledged: boolean;
}

export async function sendParcelCode(parcelId: string, input: SendCodeInput): Promise<SentCode> {
  const res = await apiClient.post(`/api/parcels/${parcelId}/send-code`, input);
  return res.data as SentCode;
}

/** Le code d'un message CODE. Jamais gardé : la réponse n'est reprise que dans la bulle, le temps de l'affichage. */
export async function revealParcelCode(messageId: string): Promise<RevealedCode> {
  const res = await apiClient.get(`/api/parcels/code-messages/${messageId}`, NO_STORE);
  return normalizeRevealed(res.data);
}

export async function listParcelMessages(deliveryId: string, withKey: string): Promise<ParcelMessage[]> {
  const res = await apiClient.get(`/api/parcels/${deliveryId}/messages`, { params: { with: withKey }, ...NO_STORE });
  return (Array.isArray(res.data) ? res.data : []).map(normalizeParcelMessage);
}

export async function postParcelMessage(deliveryId: string, withKey: string, content: string, replyTo?: string | null): Promise<ParcelMessage> {
  const res = await apiClient.post(`/api/parcels/${deliveryId}/messages`, { content, replyTo: replyTo ?? undefined }, { params: { with: withKey } });
  return normalizeParcelMessage(res.data);
}

/** Flux en direct d'un fil ; retourne la fonction d'arrêt. */
export function openParcelStream(deliveryId: string, withKey: string, onMessage: (m: ParcelMessage) => void, onStatus?: (status: "open" | "error") => void): () => void {
  return openAuthedEventStream(
    `/api/parcels/${deliveryId}/stream?with=${encodeURIComponent(withKey)}`,
    freshAccessToken,
    (data) => {
      const m = parseMessageEvent(data);
      if (m) onMessage(m);
    },
    (status) => onStatus?.(status),
  );
}
