import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import { myAnnouncements, ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Envois du propriétaire : les annonces qu'il a publiées (le Core ne répond que pour l'utilisateur du jeton), y compris
 * celles prises au guichet pour un client. Création : le mode « devis » publie une annonce, le mode « prix fixe » (Go)
 * crée un besoin de livraison que le Core publie ; le client est toujours le propriétaire du jeton (jamais le corps).
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    if (!(await ownedRelayPoint(request, params.id))) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    return NextResponse.json({ success: true, data: await myAnnouncements(authorization) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    if (!(await ownedRelayPoint(request, params.id))) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
    const { mode, ...payload } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (mode !== "QUOTE" && mode !== "GO") return NextResponse.json({ success: false, error: "Mode d'envoi inconnu" }, { status: 400 });
    delete payload.clientId;
    delete payload.userId;
    const created = await coreFetch<unknown>(mode === "GO" ? "/api/delivery-needs" : "/api/announcements", {
      method: "POST", body: JSON.stringify(payload), authorization,
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
