import { NextResponse } from "next/server";
import { consoleUrl, ssoConfig } from "@/lib/server/sso/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Dit à l'interface si la connexion unifiée est configurée (sinon elle garde son formulaire) et où se gèrent les espaces,
 * organisations et agences (portail Yowyob, distinct du portail de connexion). Aucune valeur secrète.
 */
export function GET() {
  return NextResponse.json({ enabled: ssoConfig() !== null, consoleUrl: consoleUrl() }, { headers: { "Cache-Control": "no-store" } });
}
