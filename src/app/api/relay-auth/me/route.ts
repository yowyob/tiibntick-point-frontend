import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import { managerSpace } from "@/lib/bff/mine";

/**
 * Le gestionnaire connecté et ses points relais, lus dans le Core (D-225) : la personne est reconnue par sa session
 * Yowyob One ID (le Core vérifie le jeton), jamais par un jeton lu tel quel ni par un magasin de ce serveur.
 *   relayPoints            tous ses points (un réseau par propriétaire, une antenne Kernel par point)
 *   currentRelayPointId    celui sur lequel travaillent `/mine/**` (l'antenne du jeton, sinon le plus récent)
 * Un compte valide sans point relais donne un espace vide, pas une erreur : il peut candidater.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authorization = forwardedAuth(request);
  if (!authorization) {
    return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  }
  try {
    const me = await coreFetch<{ id: string; firstName?: string; lastName?: string; email?: string; phone?: string }>("/api/auth/me", {
      authorization,
    });
    const { relayPoints, currentRelayPointId } = await managerSpace(authorization);
    return NextResponse.json({
      success: true,
      data: {
        id: me.id,
        fullName: [me.firstName, me.lastName].filter(Boolean).join(" ") || me.email || "",
        phone: me.phone ?? "",
        email: me.email ?? "",
        managedRelayPointIds: relayPoints.map((p) => p.id),
        relayPoints,
        currentRelayPointId,
      },
    });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    // 401/403 : session refusée par le Core. Autre échec : le Core est indisponible, ce n'est pas une déconnexion.
    if (status === 401 || status === 403) {
      return NextResponse.json({ success: false, error: "Session invalide" }, { status: 401 });
    }
    return NextResponse.json({ success: false, error: "Service indisponible" }, { status: 503 });
  }
}
