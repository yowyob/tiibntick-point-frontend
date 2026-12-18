/** Lit les champs (claims) d'un JWT sans en vérifier la signature : à n'utiliser que pour l'affichage et l'expiration. */
export function decodeJwtClaims(token: string): Record<string, any> {
  try {
    const part = token.split(".")[1];
    if (!part) return {};
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const json =
      typeof Buffer !== "undefined"
        ? Buffer.from(padded, "base64").toString("utf8")
        : decodeURIComponent(
            Array.from(atob(padded))
              .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
              .join(""),
          );
    return JSON.parse(json);
  } catch {
    return {};
  }
}

/** Date d'expiration (ms epoch) du jeton, ou null s'il n'en porte pas. */
export function tokenExpiryMs(token: string | null | undefined): number | null {
  if (!token) return null;
  const exp = Number(decodeJwtClaims(token).exp);
  return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
}

/** Vrai si le jeton est expiré ou expire dans moins de `leewayMs` (par défaut 2 minutes). */
export function needsRefresh(token: string | null | undefined, now = Date.now(), leewayMs = 120_000): boolean {
  const exp = tokenExpiryMs(token);
  return exp !== null && exp - now <= leewayMs;
}
