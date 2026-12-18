import { SESSION_UPDATED_EVENT, USER_STORAGE_KEY, type User } from "@/context/AuthContext";
import { needsRefresh } from "@/lib/jwtClaims";

/**
 * Maintien d'une session ouverte par le SSO. Le jeton d'accès Kernel dure ~15 min ; le refreshToken en donne un nouveau
 * sans reconnexion. On renouvelle AVANT l'expiration (marge de 2 min), pas après un 401. Une erreur passagère (réseau
 * coupé, Kernel indisponible, 5xx) ne déconnecte jamais : le jeton actuel est gardé et on réessaiera.
 * Seul un refus définitif du refreshToken (400/401/403) met fin à la session.
 */
let inFlight: Promise<string | null> | null = null;

function readUser(): User | null {
  try {
    return JSON.parse(window.localStorage.getItem(USER_STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

/** Efface la session et ramène à l'accueil : le refreshToken est refusé, il n'y a plus rien à renouveler. */
function endSession() {
  window.localStorage.removeItem(USER_STORAGE_KEY);
  window.dispatchEvent(new Event(SESSION_UPDATED_EVENT));
  if (!/^\/(login|auth\/callback)/.test(window.location.pathname)) window.location.assign("/login");
}

/**
 * Le jeton d'accès à utiliser maintenant : renouvelé si besoin pour une session SSO, sinon celui du stockage.
 * Null : aucune session (ou session terminée).
 */
export function freshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const user = readUser();
  if (!user?.token) return Promise.resolve(null);
  if (user.via !== "sso" || !user.refreshToken || !needsRefresh(user.token)) return Promise.resolve(user.token);
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const res = await fetch("/api/auth/sso/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: user.refreshToken }),
        cache: "no-store",
      });
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        endSession();
        return null;
      }
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (!data?.accessToken) return user.token; // transitoire : on garde le jeton actuel
      // Un autre onglet a pu changer de session pendant l'appel : on ne l'écrase pas.
      const current = readUser();
      if (!current || current.id !== user.id) return current?.token ?? null;
      const next: User = { ...current, token: data.accessToken, refreshToken: data.refreshToken || current.refreshToken, expiresInSeconds: data.expiresInSeconds ?? current.expiresInSeconds };
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(SESSION_UPDATED_EVENT));
      return next.token;
    } catch {
      return user.token;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
