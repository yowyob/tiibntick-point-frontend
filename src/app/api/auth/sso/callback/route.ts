import { NextRequest, NextResponse } from "next/server";
import { decodePending, PENDING_COOKIE, ssoConfig } from "@/lib/server/sso/config";
import { kernelLogout } from "@/lib/server/sso/kernel";
import { openSession } from "@/lib/server/sso/session";
import { handleCallback, SsoError } from "@/lib/server/sso/yowauth-sso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Échange du code reçu de Yowyob One ID (POST { code, state }). Seul ce serveur voit la clé de l'application cliente et le
 * vérificateur PKCE (cookie HttpOnly posé au départ). La réponse a la forme d'une connexion par formulaire : la session
 * est ouverte côté navigateur exactement comme avant (`tiibntick_user`).
 */
export async function POST(request: NextRequest) {
  const config = ssoConfig();
  const clear = (res: NextResponse) => {
    res.cookies.set(PENDING_COOKIE, "", { path: "/", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  if (!config) return clear(NextResponse.json({ error: "sso_indisponible" }, { status: 503 }));

  const body = (await request.json().catch(() => null)) as { code?: string; state?: string } | null;
  const pending = decodePending(request.cookies.get(PENDING_COOKIE)?.value);
  const params = new URLSearchParams();
  if (body?.code) params.set("code", body.code);
  if (body?.state) params.set("state", body.state);

  try {
    const tokens = await handleCallback(config, params, pending);
    const session = await openSession(config, tokens);
    if (!session.token) {
      await kernelLogout(config, tokens.accessToken, tokens.refreshToken);
      return clear(NextResponse.json({ error: "token_missing" }, { status: 502 }));
    }
    return clear(NextResponse.json({ session, next: pending?.next ?? null }));
  } catch (err) {
    // Cause du refus (jamais de secret) : sans cette ligne, « invalid_client » (clé refusée) et « invalid_grant » (code
    // périmé, adresse de retour ou PKCE différents) se ressemblent côté navigateur.
    if (err instanceof SsoError) {
      console.error("[sso/callback] refus", err.status ?? "-", err.code);
      return clear(NextResponse.json({ error: err.code, message: err.message }, { status: err.status && err.status >= 400 ? err.status : 400 }));
    }
    console.error("[sso/callback]", err instanceof Error ? err.message : err);
    return clear(NextResponse.json({ error: "echec" }, { status: 502 }));
  }
}
