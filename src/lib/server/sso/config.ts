import { randomUUID } from "node:crypto";
import type { PendingLogin, YowAuthSsoConfig } from "./yowauth-sso";

/**
 * Connexion unifiée Yowyob (SSO, OAuth 2.0 code + PKCE). Toutes les variables sont lues côté serveur, jamais exposées
 * au navigateur (aucune NEXT_PUBLIC_*). Guide : https://auth-dev.yowyob.com/docs/sso — voir docs/SSO-YOWAUTH.md.
 *
 * Tant que la configuration est incomplète, `ssoConfig()` vaut null : la connexion est annoncée indisponible (il n'y a
 * plus de formulaire de mot de passe, Yowyob One ID est le seul moyen de se connecter).
 */

export const PENDING_COOKIE = "tnt_point_sso";

let warned = false;

export function ssoConfig(): YowAuthSsoConfig | null {
  const config = {
    portalUrl: (process.env.YOWAUTH_URL ?? "").trim().replace(/\/+$/, ""),
    kernelUrl: (process.env.KERNEL_BASE_URL ?? "").trim().replace(/\/+$/, ""),
    clientId: (process.env.KERNEL_CLIENT_ID ?? "").trim(),
    clientSecret: (process.env.KERNEL_CLIENT_API_KEY ?? "").trim(),
    redirectUri: (process.env.YOWAUTH_REDIRECT_URI ?? "").trim(),
  };
  const values = Object.values(config);
  if (values.every(Boolean)) return config;
  // Une configuration à moitié remplie est presque toujours une erreur de déploiement : la signaler une fois.
  if (!warned && values.some(Boolean)) {
    warned = true;
    console.warn(
      "[sso] configuration incomplète (YOWAUTH_URL, KERNEL_BASE_URL, KERNEL_CLIENT_ID, KERNEL_CLIENT_API_KEY, YOWAUTH_REDIRECT_URI) : la connexion est indisponible tant que les cinq variables ne sont pas toutes renseignées.",
    );
  }
  return null;
}

/** Portail Yowyob par défaut : il n'est pas secret et ne dépend pas de l'environnement du serveur (on n'y a pas toujours accès). */
export const DEFAULT_CONSOLE_URL = "https://dev.yowyob.com";

/**
 * Portail Yowyob où se créent et se gèrent espaces, organisations, agences et services abonnés. Il est distinct du
 * portail de connexion (YOWAUTH_URL, authentification seulement). Adresse publique, pas un secret : `YOWYOB_CONSOLE_URL`
 * la remplace si elle est définie et valide, sinon `DEFAULT_CONSOLE_URL`.
 */
export function consoleUrl(): string {
  const raw = (process.env.YOWYOB_CONSOLE_URL ?? "").trim().replace(/\/+$/, "");
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:") return raw;
  } catch {
    // absente ou invalide : on garde l'adresse par défaut
  }
  return DEFAULT_CONSOLE_URL;
}

/** Ce qui doit survivre à l'aller-retour vers le portail : la preuve PKCE et la page où revenir. */
export type Pending = PendingLogin & {
  /** Page où revenir après la connexion (chemin relatif de cette application). */
  next?: string;
};

export const encodePending = (p: Pending) => Buffer.from(JSON.stringify(p)).toString("base64url");

export function decodePending(raw: string | undefined): Pending | null {
  try {
    const v = JSON.parse(Buffer.from(raw ?? "", "base64url").toString("utf8"));
    if (typeof v.state !== "string" || typeof v.verifier !== "string") return null;
    return { state: v.state, verifier: v.verifier, next: safeNext(v.next) };
  } catch {
    return null;
  }
}

/** Un chemin relatif de cette application, jamais une adresse extérieure (pas de redirection ouverte). */
export function safeNext(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return undefined;
  if (raw.startsWith("/auth/callback") || raw.startsWith("/api/")) return undefined;
  return raw;
}

/** Options du cookie du parcours. `lax` est NÉCESSAIRE : le retour depuis le portail est une navigation inter-sites. */
export function pendingCookieOptions(config: YowAuthSsoConfig) {
  return {
    httpOnly: true,
    secure: config.redirectUri.startsWith("https://"),
    sameSite: "lax" as const,
    path: "/",
    maxAge: 600,
  };
}

/** En-têtes d'un appel serveur au Kernel au nom de l'application cliente de ce front. */
export function kernelHeaders(config: YowAuthSsoConfig, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Accept: "application/json",
    "X-Client-Id": config.clientId,
    "X-Api-Key": config.clientSecret,
    "X-Request-Id": randomUUID(),
    ...extra,
  };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Un identifiant valide ou undefined : jamais de texte libre transmis au portail. */
export const uuid = (value: unknown): string | undefined => (typeof value === "string" && UUID.test(value) ? value : undefined);
