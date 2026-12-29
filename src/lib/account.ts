/**
 * Statut de la personne côté TiiBnTick (D-257 à D-263) : sanction (restreint, suspendu, banni), identité vérifiée,
 * et les refus 403 que le Core renvoie pour ces motifs.
 *
 * Le Core répond 403 avec un code stable :
 *   ACCOUNT_RESTRICTED | ACCOUNT_SUSPENDED | ACCOUNT_BANNED  → { reason, until, support }
 *   IDENTITY_REQUIRED                                          → { scope: DELIVERY | WITHDRAWAL | RELAY_OPS | DECLARED_VALUE }
 *   TERMS_REQUIRED                                             → { termsVersion } : version des conditions à accepter
 * Un refus de compte est un état de la PERSONNE (pas une panne) : on le montre, on ne déconnecte pas.
 */
export type AccountStanding = "ACTIVE" | "RESTRICTED" | "SUSPENDED" | "BANNED";
export type IdentityStatus = "PENDING" | "UNDER_REVIEW" | "VERIFIED" | "REJECTED";

export interface MyAccount {
  userId: string;
  status: AccountStanding;
  statusReason?: string | null;
  statusUntil?: string | null;
  identityVerified: boolean;
  identityStatus: IdentityStatus;
  identityVerifiedAt?: string | null;
  identityRejection?: string | null;
  termsVersion?: string | null;
  /** Date de lecture : sert à dater un statut affiché hors ligne. */
  fetchedAt?: string;
  /** Statut reconstitué d'un seul refus du Core : on ignore l'état de l'identité (ne pas proposer d'envoi de pièce). */
  partial?: boolean;
}

export type Refusal =
  | { kind: "ACCOUNT"; code: "ACCOUNT_RESTRICTED" | "ACCOUNT_SUSPENDED" | "ACCOUNT_BANNED"; status: AccountStanding; reason?: string; until?: string | null }
  | { kind: "IDENTITY"; code: "IDENTITY_REQUIRED"; scope?: string }
  | { kind: "TERMS"; code: "TERMS_REQUIRED"; termsVersion?: string };

export const REFUSAL_EVENT = "tnt:account-refusal";
const CACHE_KEY = "tnt.account.v1";

const STANDING: Record<string, AccountStanding> = {
  ACCOUNT_RESTRICTED: "RESTRICTED",
  ACCOUNT_SUSPENDED: "SUSPENDED",
  ACCOUNT_BANNED: "BANNED",
};

/** Lit un refus de compte ou d'identité dans une erreur axios ; null pour toute autre erreur. */
export function readRefusal(error: unknown): Refusal | null {
  const e = error as { response?: { status?: number; data?: Record<string, unknown> & { properties?: Record<string, unknown> } } } | null;
  if (e?.response?.status !== 403) return null;
  const body = e.response.data;
  const code = typeof body?.code === "string" ? body.code : typeof body?.properties?.code === "string" ? (body.properties.code as string) : "";
  if (code in STANDING) {
    return {
      kind: "ACCOUNT",
      code: code as "ACCOUNT_RESTRICTED" | "ACCOUNT_SUSPENDED" | "ACCOUNT_BANNED",
      status: STANDING[code],
      reason: typeof body?.reason === "string" && body.reason ? body.reason : undefined,
      until: typeof body?.until === "string" ? body.until : null,
    };
  }
  if (code === "IDENTITY_REQUIRED") {
    const scope = typeof body?.scope === "string" ? body.scope : (body?.properties?.scope as string | undefined);
    return { kind: "IDENTITY", code, scope };
  }
  if (code === "TERMS_REQUIRED") {
    const version = typeof body?.termsVersion === "string" ? body.termsVersion : (body?.properties?.termsVersion as string | undefined);
    return { kind: "TERMS", code, termsVersion: version ? version : undefined };
  }
  return null;
}

/** Normalise la réponse de GET /api/v1/users/me (enveloppe ApiResponse ou objet nu). */
export function toMyAccount(raw: unknown): MyAccount {
  const r = raw as { data?: Record<string, unknown> & { userId?: unknown } } & Record<string, unknown> | null;
  const d = (r?.data?.userId ? r.data : r?.userId ? r : (r?.data ?? r ?? {})) as Record<string, unknown>;
  const status = String(d.status ?? "ACTIVE").toUpperCase();
  const identity = String(d.identityStatus ?? "PENDING").toUpperCase();
  return {
    userId: String(d.userId ?? ""),
    status: (["RESTRICTED", "SUSPENDED", "BANNED"].includes(status) ? status : "ACTIVE") as AccountStanding,
    statusReason: (d.statusReason as string) ?? null,
    statusUntil: (d.statusUntil as string) ?? null,
    identityVerified: d.identityVerified === true || identity === "VERIFIED",
    identityStatus: (["UNDER_REVIEW", "VERIFIED", "REJECTED"].includes(identity) ? identity : "PENDING") as IdentityStatus,
    identityVerifiedAt: (d.identityVerifiedAt as string) ?? null,
    identityRejection: (d.identityRejection as string) ?? null,
    termsVersion: (d.termsVersion as string) ?? null,
  };
}

/** Le statut que dit un refus de compte du Core, quand la lecture du statut est elle-même refusée (compte banni ou suspendu). */
export function accountFromRefusal(refusal: Extract<Refusal, { kind: "ACCOUNT" }>, previous: MyAccount | null, userId: string): MyAccount {
  return {
    ...(previous ?? { userId, identityVerified: false, identityStatus: "PENDING" as IdentityStatus, partial: true }),
    status: refusal.status,
    statusReason: refusal.reason ?? null,
    statusUntil: refusal.until ?? null,
  };
}

export const isSanctioned = (a?: Pick<MyAccount, "status"> | null): boolean => !!a && a.status !== "ACTIVE";

/** Un compte restreint lit mais n'écrit pas ; suspendu ou banni ne fait rien (sauf écrire au support). */
export const canWrite = (a?: Pick<MyAccount, "status"> | null): boolean => !a || a.status === "ACTIVE";

export function emitRefusal(refusal: Refusal): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<Refusal>(REFUSAL_EVENT, { detail: refusal }));
}

/** Dernier statut connu, daté : affiché en lecture seule quand le réseau manque. */
export function saveAccount(account: MyAccount, now: Date = new Date()): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...account, fetchedAt: now.toISOString() }));
  } catch {
    /* stockage plein ou refusé : le statut reste lisible en ligne */
  }
}

export function loadAccount(userId?: string): MyAccount | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as MyAccount;
    return userId && a.userId !== userId ? null : a;
  } catch {
    return null;
  }
}

export function clearAccount(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* rien à faire */
  }
}
