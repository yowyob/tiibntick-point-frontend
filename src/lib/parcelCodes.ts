/**
 * Codes de remise d'un colis (6 chiffres) et messagerie du colis, côté guichet du point relais.
 *
 *   DEPOSIT  code de dépôt     : détenu par le guichet ; le livreur qui dépose le colis le tape dans son application
 *   EXIT     code de sortie    : détenu par le guichet ; le livreur suivant qui reprend le colis le tape
 *   DELIVERY code de livraison : donné au destinataire final, tapé par le guichet à la remise (jamais accepté dans un relais intermédiaire)
 *   PICKUP   code de retrait   : propre à l'expéditeur et au livreur (le guichet n'en lit jamais)
 *
 * Le livreur ne lit jamais un code : le guichet le lui dicte ou le lui envoie dans la messagerie du colis.
 * Logique pure : aucun réseau, aucun DOM.
 */
export type HandoverCodeKind = "PICKUP" | "DELIVERY" | "DEPOSIT" | "EXIT";
export const HANDOVER_CODE_KINDS: HandoverCodeKind[] = ["PICKUP", "DELIVERY", "DEPOSIT", "EXIT"];

/** Durée pendant laquelle un code affiché reste lisible avant de se masquer de lui-même. */
export const REVEAL_MS = 20_000;

/** Blocage après trop d'essais faux (environ 15 minutes) quand le Core ne dit pas la durée exacte. */
export const DEFAULT_BLOCK_SECONDS = 15 * 60;

type ErrLike = { response?: { status?: number; data?: unknown; headers?: Record<string, unknown> } } | null | undefined;

const bodyOf = (err: unknown): Record<string, unknown> => {
  const data = (err as ErrLike)?.response?.data;
  return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
};
const statusOf = (err: unknown): number | undefined => (err as ErrLike)?.response?.status;

/** Code d'erreur stable du corps d'une réponse du Core (`code`, ou `properties.code` pour un ProblemDetail). */
export function errorCodeOf(err: unknown): string {
  const body = bodyOf(err);
  if (typeof body.code === "string") return body.code;
  const props = body.properties as Record<string, unknown> | undefined;
  return typeof props?.code === "string" ? props.code : "";
}

// ── Saisie du code de livraison à la remise ─────────────────────────────────────────────────────────────────────

/** Ce que le Core a refusé dans la saisie d'un code. */
export type HandoverProblem =
  | { kind: "INVALID" }
  | { kind: "BLOCKED"; retryAfterSeconds: number }
  | { kind: "NOT_DESTINATION_RELAY" }
  | { kind: "IDENTITY_REQUIRED" }
  | { kind: "RELAY_CLOSED"; nextOpening?: string; because: string }
  | { kind: "RELAY_FULL"; capacity?: number; nearby: NearbyRelay[] }
  | { kind: "RATE_LIMITED"; retryAfterSeconds: number };

/** Relais voisin proposé quand celui-ci est plein (409 RELAY_FULL). */
export interface NearbyRelay { relayId: string; name: string; distanceKm?: number; availableSlots?: number }

/** En-tête de réponse, quelle que soit la casse ou la forme (objet simple ou AxiosHeaders). */
function headerOf(err: unknown, name: string): unknown {
  const headers = (err as ErrLike)?.response?.headers as (Record<string, unknown> & { get?: (n: string) => unknown }) | undefined;
  if (!headers) return undefined;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

/**
 * Durée du blocage : `retryAfterSeconds` du corps, sinon l'en-tête `Retry-After` (en secondes), sinon « réessayez dans
 * 12 minute(s) » du message, sinon 15 minutes.
 */
export function blockSecondsFrom(err: unknown): number {
  const body = bodyOf(err);
  const given = Number(body.retryAfterSeconds);
  if (Number.isFinite(given) && given > 0) return Math.floor(given);
  const header = Number(headerOf(err, "retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.floor(header);
  const text = typeof body.message === "string" ? body.message : typeof body.detail === "string" ? body.detail : "";
  const minutes = /(\d+)\s*minute/i.exec(text);
  if (minutes) return Math.max(60, Number(minutes[1]) * 60);
  return DEFAULT_BLOCK_SECONDS;
}

/** Reconnaît les refus propres aux codes de remise ; `null` pour toute autre erreur. */
export function readHandoverProblem(err: unknown): HandoverProblem | null {
  const status = statusOf(err);
  const code = errorCodeOf(err);
  // 400 INVALID_HANDOVER_CODE (changement de statut) ou 422 PICKUP_CODE_INVALID (retrait d'un dépôt) : le code est faux ou manque.
  if ((status === 400 && code === "INVALID_HANDOVER_CODE") || (status === 422 && code === "PICKUP_CODE_INVALID")) return { kind: "INVALID" };
  if (status === 429 && code === "HANDOVER_CODE_BLOCKED") return { kind: "BLOCKED", retryAfterSeconds: blockSecondsFrom(err) };
  if (status === 409 && code === "NOT_DESTINATION_RELAY") return { kind: "NOT_DESTINATION_RELAY" };
  if (status === 403 && code === "IDENTITY_REQUIRED") return { kind: "IDENTITY_REQUIRED" };
  // Horaires, fermetures et jours fériés (audit 2026-12-25) : le dépôt ou le retrait hors ouverture est refusé.
  if (status === 409 && code === "RELAY_CLOSED") {
    const body = bodyOf(err);
    const because = typeof body.closedBecause === "string" && ["OUTSIDE_HOURS", "CLOSURE", "HOLIDAY"].includes(body.closedBecause) ? body.closedBecause : "OTHER";
    return { kind: "RELAY_CLOSED", nextOpening: typeof body.nextOpening === "string" ? body.nextOpening : undefined, because };
  }
  if (status === 409 && code === "RELAY_FULL") {
    const body = bodyOf(err);
    const nearby = (Array.isArray(body.nearby) ? body.nearby : []).flatMap((n): NearbyRelay[] => {
      const r = n as Record<string, unknown>;
      return typeof r?.relayId === "string" && typeof r?.name === "string"
        ? [{ relayId: r.relayId, name: r.name, distanceKm: typeof r.distanceKm === "number" ? r.distanceKm : undefined, availableSlots: typeof r.availableSlots === "number" ? r.availableSlots : undefined }]
        : [];
    });
    return { kind: "RELAY_FULL", capacity: typeof body.capacity === "number" ? body.capacity : undefined, nearby };
  }
  // 429 RATE_LIMITED (Retry-After) : trop de demandes ; ne pas confondre avec le blocage des codes faux (HANDOVER_CODE_BLOCKED).
  if (status === 429) return { kind: "RATE_LIMITED", retryAfterSeconds: blockSecondsFrom(err) > 0 && blockSecondsFrom(err) !== DEFAULT_BLOCK_SECONDS ? blockSecondsFrom(err) : 60 };
  return null;
}

/** Le code de livraison est de 6 chiffres : en envoyer un autre ferait compter un essai faux pour rien (5 essais, puis blocage). */
export const isSixDigits = (v: string): boolean => /^\d{6}$/.test(v);

/** Clé de traduction du message à montrer pour un refus de remise ou de dépôt ; générique quand le Core n'a rien de plus précis. */
export function handoverErrorKey(err: unknown): string {
  const problem = readHandoverProblem(err);
  if (problem) return handoverProblemKey(problem);
  const status = statusOf(err);
  const code = errorCodeOf(err);
  if (!status) return "parcel.handover.err_offline";
  if (code === "ALREADY_RETRIEVED" || code === "DELIVERY_NOT_AT_RELAY") return "parcel.handover.err_state";
  if (status === 404) return "parcel.handover.err_not_found";
  if (status === 403) return "parcel.handover.err_forbidden";
  return "manager.handover.failed";
}

/** Clé de traduction du message à montrer pour un refus de code. */
export function handoverProblemKey(p: HandoverProblem): string {
  switch (p.kind) {
    case "INVALID": return "parcel.handover.err_invalid";
    case "BLOCKED": return "parcel.handover.err_blocked";
    case "NOT_DESTINATION_RELAY": return "parcel.handover.err_not_destination";
    case "IDENTITY_REQUIRED": return "parcel.handover.err_identity";
    case "RELAY_CLOSED": return "parcel.handover.err_relay_closed";
    case "RELAY_FULL": return "parcel.handover.err_relay_full";
    case "RATE_LIMITED": return "parcel.handover.err_rate_limited";
  }
}

/** Valeurs à glisser dans le texte d'un refus (`t(handoverProblemKey(p), handoverProblemParams(p, t))`). */
export function handoverProblemParams(p: HandoverProblem, t: (key: string, params?: Record<string, unknown>) => string): Record<string, unknown> {
  switch (p.kind) {
    case "RELAY_CLOSED": {
      const when = p.nextOpening ? new Date(p.nextOpening) : null;
      const reopens = when && !Number.isNaN(when.getTime()) ? t("parcel.handover.err_relay_closed_reopens", { when: when.toLocaleString() }) : "";
      return { because: t(`parcel.handover.closed_because_${p.because}`), reopens };
    }
    case "RELAY_FULL": return { capacity: p.capacity ?? "" };
    case "RATE_LIMITED": return { seconds: p.retryAfterSeconds };
    default: return {};
  }
}

/** Un blocage a une échéance, gardée le temps de la session : fermer puis rouvrir la fenêtre ne le lève pas. */
const blocks = new Map<string, number>();

export function rememberBlock(key: string, retryAfterSeconds: number, now: number = Date.now()): number {
  const until = now + retryAfterSeconds * 1000;
  blocks.set(key, until);
  return until;
}

/** Secondes restantes avant la fin du blocage ; 0 quand il n'y en a plus. */
export function remainingBlockSeconds(key: string, now: number = Date.now()): number {
  const until = blocks.get(key);
  if (!until) return 0;
  const left = Math.ceil((until - now) / 1000);
  if (left <= 0) { blocks.delete(key); return 0; }
  return left;
}

export const forgetBlock = (key: string): void => { blocks.delete(key); };

/** « 14:32 » pour le compte à rebours. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ── Codes du guichet ─────────────────────────────────────────────────────────────────────────────────────────────

/** Réponse de `GET /api/relay-handovers/codes` : chaque code est nul quand il ne s'applique pas (ou que l'étape est faite). */
export interface StepCodes {
  deliveryId: string | null;
  status: string | null;
  depositCode: string | null;
  exitCode: string | null;
  /** Vrai quand l'appel qui a répondu vient de créer un code ; faux sur une relecture (`issue=false`) ou quand le Core ne le dit pas. */
  issuedNow: boolean;
}

export function normalizeStepCodes(raw: unknown): StepCodes {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const code = (v: unknown) => (typeof v === "string" && /^\d{4,8}$/.test(v.trim()) ? v.trim() : null);
  return { deliveryId: d.deliveryId != null ? String(d.deliveryId) : null, status: d.status != null ? String(d.status) : null, depositCode: code(d.depositCode), exitCode: code(d.exitCode), issuedNow: d.issuedNow === true };
}

/** Le code à donner maintenant : dépôt quand le colis arrive ici, sortie quand il est stocké ici ; null quand aucun ne s'applique. */
export function applicableCode(codes: StepCodes): { kind: "DEPOSIT" | "EXIT"; code: string } | null {
  if (codes.depositCode) return { kind: "DEPOSIT", code: codes.depositCode };
  if (codes.exitCode) return { kind: "EXIT", code: codes.exitCode };
  return null;
}

/** « 123 456 » : lisible à voix haute ; la valeur copiée reste « 123456 ». */
export function groupCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

// ── Interlocuteurs et messages du colis ──────────────────────────────────────────────────────────────────────────

export type ParcelRole = "CLIENT" | "FREELANCER" | "RECIPIENT" | "RELAY";

export interface ParcelParty {
  /** Ce que la messagerie appelle `with` : l'identifiant de la personne, ou celui du point relais pour son guichet. */
  key: string;
  role: ParcelRole | string;
  name: string;
}

export interface ParcelParties {
  /** Identifiant de la LIVRAISON : c'est lui qui désigne la conversation du colis. */
  deliveryId: string;
  needId: string | null;
  status: string | null;
  myRoles: string[];
  others: ParcelParty[];
}

export function normalizeParties(raw: unknown): ParcelParties {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const others = Array.isArray(d.others) ? (d.others as Record<string, unknown>[]) : [];
  return {
    deliveryId: String(d.deliveryId ?? ""),
    needId: d.needId != null ? String(d.needId) : null,
    status: d.status != null ? String(d.status) : null,
    myRoles: Array.isArray(d.myRoles) ? d.myRoles.map(String) : [],
    others: others.map((p) => ({ key: String(p?.key ?? ""), role: String(p?.role ?? ""), name: typeof p?.name === "string" ? p.name.trim() : "" })).filter((p) => p.key),
  };
}

/** Les livreurs du colis : seuls destinataires possibles d'un code de dépôt ou de sortie envoyé par le guichet. */
export const couriersOf = (parties: Pick<ParcelParties, "others">): ParcelParty[] => parties.others.filter((p) => p.role === "FREELANCER");

export const partyRoleKey = (role: string): string =>
  role === "FREELANCER" ? "parcel.role.courier" : role === "RECIPIENT" ? "parcel.role.recipient" : role === "RELAY" ? "parcel.role.relay" : "parcel.role.client";

/** La messagerie n'existe pas pour ce colis (livraison sans besoin, colis inconnu, autre participant). */
export function isParcelChatUnavailable(err: unknown): boolean {
  const status = statusOf(err);
  const code = errorCodeOf(err);
  return code === "PARCEL_WITHOUT_NEED" || code === "PARCEL_NOT_FOUND" || status === 404;
}

export interface ParcelMessage {
  id: string;
  kind: "TEXT" | "SYSTEM" | "CODE" | string;
  senderId: string;
  senderName: string;
  senderRole: string;
  content: string;
  createdAt: string;
  removed: boolean;
  /**
   * Seulement sur la réponse à l'envoi d'un message, jamais sur la lecture ni sur le flux : `CONTENT_MASKED` quand le Core a masqué
   * un code à 6 chiffres tapé dans le texte (l'auteur seul en est prévenu). Absent sinon.
   */
  warning?: string | null;
}

/** Avertissement du Core quand un code à 6 chiffres tapé dans un message TEXTE a été masqué. */
export const CONTENT_MASKED = "CONTENT_MASKED";

/**
 * Message du Core au format d'affichage. Un message `CODE` ne porte jamais le code : son contenu est forcé à un repère neutre,
 * pour qu'aucun aperçu, titre ni journal ne puisse l'afficher.
 */
export function normalizeParcelMessage(raw: unknown): ParcelMessage {
  const m = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown> & { sender?: Record<string, unknown> };
  const kind = typeof m.kind === "string" ? m.kind : "TEXT";
  const sender = m.sender ?? {};
  return {
    id: String(m.id),
    kind,
    senderId: String(m.senderId ?? sender.id ?? ""),
    senderName: [sender.firstName, sender.lastName].filter((x) => typeof x === "string" && x).join(" "),
    senderRole: String(sender.role ?? ""),
    content: kind === "CODE" ? "[code]" : String(m.content ?? ""),
    createdAt: String(m.createdAt ?? new Date().toISOString()),
    removed: m.removed === true,
    ...(typeof m.warning === "string" && m.warning ? { warning: m.warning } : {}),
  };
}

/** La réponse à l'envoi dit-elle que le Core a masqué un code dans le texte ? */
export const wasContentMasked = (sent: Pick<ParcelMessage, "warning">): boolean => sent.warning === CONTENT_MASKED;

/**
 * Ce message est-il de moi ? `senderId` du Core est le `sub` de ma session. Un guichet a plusieurs personnes derrière lui : quand
 * l'autre côté est une personne, tout ce qui ne vient pas d'elle est de mon côté (collègues du guichet compris) ; quand l'autre
 * côté est aussi un guichet, seul mon identifiant dit que c'est moi (les deux côtés portent le rôle RELAY).
 */
export function isMine(message: Pick<ParcelMessage, "senderId" | "senderRole">, peer: Pick<ParcelParty, "key" | "role">, myId: string | undefined): boolean {
  if (myId && message.senderId === myId) return true;
  if (peer.role === "RELAY") return false;
  return message.senderId !== peer.key;
}

/** Fusionne des messages dans la liste : pas de doublon par identifiant, ordre chronologique. */
export function mergeParcelMessages(current: ParcelMessage[], incoming: ParcelMessage[]): ParcelMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

/** Événement SSE du Core : seul un nouveau message nous intéresse ici (`{type:"message", message}`). */
export function parseMessageEvent(data: string): ParcelMessage | null {
  try {
    const raw = JSON.parse(data) as { type?: string; message?: { id?: unknown } };
    return raw?.type === "message" && raw.message?.id ? normalizeParcelMessage(raw.message) : null;
  } catch {
    return null;
  }
}

// ── Envoi et lecture d'un code ───────────────────────────────────────────────────────────────────────────────────

const CODE_ERRORS: Record<string, string> = {
  REMOTE_SEND_NOT_ACKNOWLEDGED: "parcel.err.remote_not_acknowledged",
  WRONG_CODE_RECIPIENT: "parcel.err.wrong_code_recipient",
  RELAY_STEP_NOT_AVAILABLE: "parcel.err.step_not_available",
  STEP_ALREADY_DONE: "parcel.err.step_already_done",
  PARCEL_NOT_FOUND: "parcel.err.parcel_not_found",
  PARCEL_WITHOUT_NEED: "parcel.err.parcel_without_need",
  CODE_NOT_YOURS: "parcel.err.code_not_yours",
  IDENTITY_REQUIRED: "parcel.err.identity",
};

/** Clé de traduction du message à montrer quand le Core refuse la lecture, l'envoi ou la révélation d'un code. */
export function parcelCodeErrorKey(err: unknown): string {
  const byCode = CODE_ERRORS[errorCodeOf(err)];
  if (byCode) return byCode;
  const status = statusOf(err);
  if (!status) return "parcel.err.offline";
  if (status === 403) return "parcel.err.forbidden";
  if (status === 404) return "parcel.err.parcel_not_found";
  if (status === 429) return "parcel.err.rate";
  return "parcel.err.generic";
}

export interface RevealedCode {
  messageId: string;
  deliveryId: string;
  kind: HandoverCodeKind;
  state: "OPEN" | "DONE";
  /** Nul dès que l'étape est faite. */
  code: string | null;
}

export function normalizeRevealed(raw: unknown): RevealedCode {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind = HANDOVER_CODE_KINDS.includes(d.kind as HandoverCodeKind) ? (d.kind as HandoverCodeKind) : "PICKUP";
  const state = d.state === "DONE" ? "DONE" : "OPEN";
  return { messageId: String(d.messageId ?? ""), deliveryId: String(d.deliveryId ?? ""), kind, state, code: state === "OPEN" && typeof d.code === "string" && d.code ? d.code : null };
}
