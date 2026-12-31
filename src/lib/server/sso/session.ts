import type { User } from "@/context/AuthContext";
import { coreFetch } from "@/lib/bff/coreBackend";
import { decodeJwtClaims } from "@/lib/jwtClaims";
import { realEmail, splitName } from "@/lib/identity";
import { kernelProfile } from "./kernel";
import type { SsoTokens, YowAuthSsoConfig } from "./yowauth-sso";

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Profil métier renvoyé par GET /api/auth/me du Core (le même que pour la connexion par formulaire). */
type CoreMe = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  isActive?: boolean;
  userType?: string;
  clientId?: string;
  freelancerId?: string;
};

/** Rôles portés par le jeton (`authorities` ou `roles`) ou, à défaut, par le profil du Kernel. */
function authoritiesOf(claims: Record<string, any>, profile: Record<string, any>): string[] {
  for (const source of [claims.authorities, claims.roles, profile.authorities, profile.roles]) {
    if (Array.isArray(source) && source.length) {
      return source.map((a) => (typeof a === "string" ? a : String(a?.code ?? a?.name ?? a)));
    }
  }
  return [];
}

const roleOf = (a: string) => a.replace(/^ROLE_/i, "").toUpperCase();

/** Même règle que l'interface du Go : administrateur, livreur (freelance ou permanent), sinon client. */
export function userTypeFromAuthorities(authorities: string[]): User["userType"] {
  const roles = authorities.map(roleOf);
  if (roles.some((r) => r === "TNT_ADMIN" || r === "ADMIN")) return "ADMIN";
  if (roles.some((r) => r === "FREELANCER" || r === "PERMANENT_DELIVERER" || r === "LIVREUR")) return "LIVREUR";
  return "CLIENT";
}

/**
 * Session de l'interface à partir de ce que rend l'échange du code (jetons + espace/organisation choisis sur One ID),
 * du profil du Kernel (affichage) et du profil métier du Core (type de compte, identifiants client / livreur).
 * Sans réponse du Core, la session s'ouvre avec ce que portent le jeton et le Kernel : le compte n'a simplement pas
 * encore de profil métier.
 */
export function sessionFromSso(tokens: SsoTokens, kernel: Record<string, any> | null | undefined, core: CoreMe | null | undefined): User {
  const me = kernel ?? {};
  const claims = decodeJwtClaims(tokens.accessToken);
  const authorities = authoritiesOf(claims, me);
  const named = splitName(me.fullName ?? me.username);
  const userType = core?.userType === "ADMIN" || core?.userType === "CLIENT" || core?.userType === "LIVREUR" ? core.userType : userTypeFromAuthorities(authorities);
  return {
    token: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? undefined,
    via: "sso",
    expiresInSeconds: tokens.expiresIn || undefined,
    id: text(core?.id) || tokens.userId || text(claims.sub),
    firstName: text(core?.firstName) || text(me.firstName) || named.firstName,
    lastName: text(core?.lastName) || text(me.lastName) || named.lastName,
    // L'adresse montrée est une vraie boîte : celle du Core si elle est réelle, puis l'adresse de secours du Kernel
    // (la boîte lue par la personne), puis l'adresse de connexion du compte. Jamais l'adresse technique du Core.
    email: realEmail(core?.email) || realEmail(me.recoveryEmail) || realEmail(me.email) || realEmail(claims.email),
    username: text(me.username) || text(claims.preferred_username) || undefined,
    phone: text(core?.phone) || text(me.phoneNumber) || text(me.phone),
    userType,
    isActive: core?.isActive ?? String(me.status ?? "ACTIVE").toUpperCase() !== "DISABLED",
    clientId: core?.clientId || undefined,
    deliveryPersonId: core?.freelancerId || undefined,
    // Le Core résout l'espace d'après le claim `tid` du jeton.
    tenantId: text(claims.tid) || tokens.tenantId,
    organizationId: tokens.organizationId ?? undefined,
    agencyId: tokens.agencyId ?? undefined,
  };
}

/** Ouvre la session de l'interface : profil du Kernel puis profil métier du Core (lecture seule, jamais bloquante). */
export async function openSession(config: YowAuthSsoConfig, tokens: SsoTokens): Promise<User> {
  const kernel = await kernelProfile(config, tokens.accessToken, tokens.tenantId);
  const core = await coreFetch<CoreMe>("/api/auth/me", { authorization: `Bearer ${tokens.accessToken}` }).catch(() => null);
  return sessionFromSso(tokens, kernel.ok ? kernel.data : null, core);
}
