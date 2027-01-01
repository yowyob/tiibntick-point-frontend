/**
 * Fin de garde et rappels des colis déposés au point relais (`GET /api/relay-deposits/relay-point/{id}/storage` et `/mine/storage`).
 * Les dates sont celles du Core : le front n'en calcule aucune. La réponse ne porte aucun contact (ni expéditeur, ni destinataire,
 * ni livreur) et rien n'en est gardé hors de l'écran. Logique pure : aucun réseau, aucun DOM.
 */
export type StorageState = "RUNNING" | "EXPIRED" | "NONE";
export type ReminderKind = "EARLY_1" | "EARLY_2" | "STORAGE_EXPIRING";

export interface StorageReminder {
  kind: ReminderKind;
  scheduledAt: string | null;
  sent: boolean;
  /** Seulement connu pour STORAGE_EXPIRING : le Core ne garde pas l'heure d'envoi des rappels précoces. */
  sentAt: string | null;
}

export interface StorageEntry {
  /** Identifiant du colis déposé (le même que le numéro de suivi des lignes du stock). */
  packetId: string;
  relayPointId: string | null;
  depositId: string | null;
  /** Statut de la livraison dans le Core (`AT_RELAY_HUB`, `FAILED`…), ou null quand elle est introuvable. */
  deliveryStatus: string | null;
  /** Nul quand `storageState` vaut NONE. */
  storageEndsAt: string | null;
  storageDays: number | null;
  storageState: StorageState;
  reminders: StorageReminder[];
  /**
   * Le code de suivi public du colis (celui que la carte de Link sait résoudre), ou null quand la livraison est introuvable.
   * Ce n'est PAS `packetId`, qui est l'identifiant interne du colis.
   */
  trackingCode: string | null;
}

const REMINDER_KINDS: ReminderKind[] = ["EARLY_1", "EARLY_2", "STORAGE_EXPIRING"];

const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const validDate = (v: unknown): string | null => {
  const s = text(v);
  return s && Number.isFinite(Date.parse(s)) ? s : null;
};

export function normalizeReminder(raw: unknown): StorageReminder | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!REMINDER_KINDS.includes(r.kind as ReminderKind)) return null;
  return { kind: r.kind as ReminderKind, scheduledAt: validDate(r.scheduledAt), sent: r.sent === true, sentAt: validDate(r.sentAt) };
}

/**
 * Un élément de la réponse. Un état inconnu ou absent vaut NONE (pas de date, pas d'erreur) : c'est aussi le cas d'un colis retiré
 * ou d'une livraison illisible. En NONE, aucune date n'est reprise même si le Core en envoyait une.
 */
export function normalizeStorageEntry(raw: unknown): StorageEntry | null {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const deposit = (d.deposit && typeof d.deposit === "object" ? d.deposit : {}) as Record<string, unknown>;
  const packetId = text(deposit.packetId);
  if (!packetId) return null;
  const state: StorageState = d.storageState === "RUNNING" || d.storageState === "EXPIRED" ? d.storageState : "NONE";
  const endsAt = state === "NONE" ? null : validDate(d.storageEndsAt);
  const days = Number(d.storageDays);
  return {
    packetId,
    relayPointId: text(deposit.relayPointId),
    depositId: text(deposit.id),
    deliveryStatus: text(d.deliveryStatus),
    storageEndsAt: endsAt,
    storageDays: state !== "NONE" && Number.isFinite(days) && d.storageDays != null ? days : null,
    storageState: state,
    reminders: Array.isArray(d.reminders) ? d.reminders.map(normalizeReminder).filter((r): r is StorageReminder => r !== null) : [],
    trackingCode: text(d.trackingCode),
  };
}

export function normalizeStorage(raw: unknown): StorageEntry[] {
  return (Array.isArray(raw) ? raw : []).map(normalizeStorageEntry).filter((e): e is StorageEntry => e !== null);
}

/** Les éléments par colis, pour joindre le stock et la garde. */
export const storageByPacket = (entries: StorageEntry[]): Map<string, StorageEntry> => new Map(entries.map((e) => [e.packetId, e]));

export const storageStateKey = (s: StorageState): string => `manager.storage.state_${s.toLowerCase()}`;
export const reminderKindKey = (k: ReminderKind): string => `manager.storage.reminder_${k.toLowerCase()}`;

/** Un rappel est-il passé sans avoir été déclenché par le Core ? (échéance dépassée, `sent` faux) */
export const isReminderLate = (r: StorageReminder, now: number = Date.now()): boolean => !r.sent && r.scheduledAt !== null && Date.parse(r.scheduledAt) < now;

/** Jours entiers restants avant la fin de garde (0 le dernier jour, négatif une fois dépassée) ; null sans échéance. */
export function daysLeft(endsAt: string | null, now: number = Date.now()): number | null {
  if (!endsAt) return null;
  return Math.floor((Date.parse(endsAt) - now) / 86_400_000);
}
