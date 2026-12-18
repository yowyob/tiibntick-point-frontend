import { NextRequest, NextResponse } from "next/server";
import { ssoConfig } from "@/lib/server/sso/config";
import { kernelRefresh } from "@/lib/server/sso/kernel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Renouvelle une session ouverte par le SSO (POST { refreshToken }). Le jeton appartient à l'application cliente de ce
 * front : seul le Kernel, avec cette clé, peut le faire tourner. Un refus définitif (400/401/403) met fin à la session ;
 * une erreur passagère (5xx, réseau) ne doit jamais déconnecter : le navigateur réessaie.
 */
export async function POST(request: NextRequest) {
  const config = ssoConfig();
  if (!config) return NextResponse.json({ message: "SSO non configuré : session non renouvelable." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const refreshToken = String(body?.refreshToken ?? "").trim();
  if (!refreshToken) return NextResponse.json({ message: "refreshToken requis." }, { status: 400 });

  const result = await kernelRefresh(config, refreshToken);
  const data = result.data ?? {};
  const accessToken = data.accessToken || data.token;
  if (!result.ok || !accessToken) {
    return NextResponse.json({ message: result.message || "Session expirée, reconnectez-vous.", errorCode: result.errorCode }, { status: result.ok ? 502 : result.status || 401 });
  }
  return NextResponse.json(
    {
      accessToken,
      refreshToken: data.refreshToken || refreshToken,
      expiresInSeconds: data.accessExpiresInSeconds ?? data.expiresInSeconds,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
