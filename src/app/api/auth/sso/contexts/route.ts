import { NextRequest, NextResponse } from "next/server";
import { decodeJwtClaims } from "@/lib/jwtClaims";
import { ssoConfig, uuid } from "@/lib/server/sso/config";
import { openSession } from "@/lib/server/sso/session";
import { listWorkContexts, SsoError, switchWorkContext } from "@/lib/server/sso/yowauth-sso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Les organisations et agences de la personne (GET), et le passage de l'une à l'autre sans mot de passe (POST
 * { tenantId, organizationId, agencyId }). Le jeton de la personne vient de l'en-tête Authorization : la réponse au
 * changement a la forme d'une connexion (nouveaux jetons et profil), le navigateur remplace sa session.
 */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const bearer = (req: NextRequest) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();

function failure(err: unknown) {
  if (err instanceof SsoError) return json({ error: err.code, message: err.message }, err.status === 401 || err.status === 403 || err.status === 404 ? err.status : 502);
  console.error("[sso/contexts]", err instanceof Error ? err.message : err);
  return json({ error: "echec" }, 502);
}

export async function GET(req: NextRequest) {
  const config = ssoConfig();
  if (!config) return json({ error: "sso_indisponible" }, 503);
  const token = bearer(req);
  if (!token) return json({ error: "sans_session" }, 401);
  try {
    return json({ contexts: await listWorkContexts(config, token) });
  } catch (err) {
    // Kernel antérieur au changement de contexte : il reste le choix par le portail.
    if (err instanceof SsoError && err.status === 404) return json({ contexts: [], unsupported: true });
    return failure(err);
  }
}

export async function POST(req: NextRequest) {
  const config = ssoConfig();
  if (!config) return json({ error: "sso_indisponible" }, 503);
  const token = bearer(req);
  if (!token) return json({ error: "sans_session" }, 401);
  const body = await req.json().catch(() => null);
  const tenantId = uuid(body?.tenantId);
  if (!tenantId) return json({ error: "demande_invalide" }, 400);
  const organizationId = uuid(body?.organizationId) ?? null;

  try {
    const next = await switchWorkContext(config, token, { tenantId, organizationId, agencyId: uuid(body?.agencyId) ?? null });
    if (next.mfaRequired) {
      const q = new URLSearchParams({ prompt: "select_account" });
      if (organizationId) q.set("organization_id", organizationId);
      return json({ next: `/api/auth/sso/start?${q}` });
    }
    const userId = String(decodeJwtClaims(next.accessToken).sub ?? "");
    return json({ session: await openSession(config, { ...next, userId }) });
  } catch (err) {
    return failure(err);
  }
}
