import { NextRequest, NextResponse } from "next/server";
import { ssoConfig } from "@/lib/server/sso/config";
import { kernelLogout } from "@/lib/server/sso/kernel";
import { logoutUrl } from "@/lib/server/sso/yowauth-sso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Révoque la session côté Kernel (meilleur effort : on répond toujours 200 pour ne jamais bloquer la sortie locale) et
 * donne l'adresse de Yowyob One ID où fermer sa session : sans cela, le clic suivant sur « Connexion » reconnecterait la
 * personne en silence.
 */
export async function POST(request: NextRequest) {
  const config = ssoConfig();
  if (!config) return NextResponse.json({ revoked: false });
  const body = await request.json().catch(() => ({}));
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  let revoked = false;
  try {
    if (token) revoked = (await kernelLogout(config, token, body?.refreshToken || undefined)).ok;
  } catch {
    /* la déconnexion locale prime */
  }
  const redirect = logoutUrl(config, new URL("/", new URL(config.redirectUri).origin).toString());
  return NextResponse.json({ revoked, redirect });
}
