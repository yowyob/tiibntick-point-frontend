import { NextRequest, NextResponse } from "next/server";
import { encodePending, PENDING_COOKIE, pendingCookieOptions, safeNext, ssoConfig, uuid } from "@/lib/server/sso/config";
import { startLogin } from "@/lib/server/sso/yowauth-sso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Départ vers Yowyob One ID (boutons « Connexion » et « Créer un compte », de simples liens <a>).
 *   ?prompt=create           ouvre directement la création de compte
 *   ?prompt=login            redemande la connexion même si One ID a encore une session
 *   ?prompt=select_account   montre le choix de l'organisation et de l'agence
 *   ?organization_id=&agency_id=   organisation et agence visées (lanceur d'une autre application) : de simples
 *                                  souhaits, le Kernel décide
 *   ?next=/chemin            page où revenir (chemin de cette application)
 */
export function GET(req: NextRequest) {
  const config = ssoConfig();
  if (!config) {
    // Redirection RELATIVE : derrière un proxy, l'URL de la requête peut porter l'adresse interne du conteneur.
    return new NextResponse(null, { status: 302, headers: { Location: "/login?erreur=sso-indisponible" } });
  }
  const q = req.nextUrl.searchParams;
  const asked = q.get("prompt");
  const prompt = asked === "create" || asked === "login" || asked === "select_account" ? asked : undefined;

  const { url, pending } = startLogin(config, { prompt, organizationId: uuid(q.get("organization_id")), agencyId: uuid(q.get("agency_id")) });
  const res = NextResponse.redirect(url);
  res.cookies.set(PENDING_COOKIE, encodePending({ ...pending, next: safeNext(q.get("next")) }), pendingCookieOptions(config));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
