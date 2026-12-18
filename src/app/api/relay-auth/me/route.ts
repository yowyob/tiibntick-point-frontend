import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyRelayToken } from "@/lib/jwt";
import { getRelayPointById, findRelayPointManager } from "@/lib/relayData";
import { coreFetch } from "@/lib/bff/coreBackend";

/** Le gestionnaire avec ses points relais, tels que le magasin les connaît. */
function managerPayload(manager: { id: string; fullName: string; phone: string; email: string; managedRelayPointIds?: string[] }) {
  const managedRelayPointIds = manager.managedRelayPointIds || [];
  return {
    id: manager.id,
    fullName: manager.fullName,
    phone: manager.phone,
    email: manager.email,
    managedRelayPointIds,
    relayPoints: managedRelayPointIds.map(getRelayPointById).filter(Boolean),
  };
}

export async function GET(request: NextRequest) {
  const token = cookies().get("relay_auth_token")?.value;
  if (token) {
    try {
      const payload = await verifyRelayToken(token);
      // Fetch the manager's current state from the store instead of using the token snapshot
      // This ensures newly approved relay points (linked after login) are returned immediately
      const manager = findRelayPointManager({ phone: payload.phone });
      if (!manager) {
        return NextResponse.json({ success: false, error: "Gestionnaire non trouvé" }, { status: 401 });
      }
      return NextResponse.json({ success: true, data: managerPayload(manager) });
    } catch {
      return NextResponse.json({ success: false, error: "Token invalide" }, { status: 401 });
    }
  }

  // Session ouverte par Yowyob One ID (SSO) : l'identité vient du Core, qui vérifie le jeton — jamais du jeton lu tel quel.
  const authorization = request.headers.get("authorization");
  if (authorization) {
    try {
      const me = await coreFetch<{ id: string; firstName?: string; lastName?: string; email?: string; phone?: string }>("/api/auth/me", { authorization });
      const known = findRelayPointManager({ email: me.email, phone: me.phone });
      if (known) return NextResponse.json({ success: true, data: managerPayload(known) });
      // Compte Yowyob valide, mais encore lié à aucun point relais : un espace vide, pas une erreur.
      return NextResponse.json({
        success: true,
        data: managerPayload({
          id: me.id,
          fullName: [me.firstName, me.lastName].filter(Boolean).join(" ") || me.email || "",
          phone: me.phone ?? "",
          email: me.email ?? "",
          managedRelayPointIds: [],
        }),
      });
    } catch {
      return NextResponse.json({ success: false, error: "Session invalide" }, { status: 401 });
    }
  }

  return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
}
