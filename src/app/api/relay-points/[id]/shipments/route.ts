import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Envois du point : ceux publiés pour son propriétaire, y compris ceux pris au guichet par l'équipe. Le Core décide
 * (permissions `relay-point-shipment:*` de l'appelant sur son point) et fait toujours du propriétaire le client et le
 * payeur : on ne transmet jamais de client ni d'utilisateur. Création : le mode « devis » publie une annonce, le mode
 * « prix fixe » (Go) crée un besoin de livraison que le Core publie.
 */
export const dynamic = "force-dynamic";
const MINE = "/api/v1/gofp/relay-point-profiles/mine/shipments";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    return NextResponse.json({ success: true, data: (await coreFetch<unknown[]>(MINE, { authorization: guard.authorization })) ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const { mode, ...payload } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (mode !== "QUOTE" && mode !== "GO") return NextResponse.json({ success: false, error: "Mode d'envoi inconnu" }, { status: 400 });
    delete payload.clientId;
    delete payload.userId;
    const created = await coreFetch<unknown>(`${MINE}/${mode === "GO" ? "delivery-needs" : "announcements"}`, {
      method: "POST", body: JSON.stringify(payload), authorization: guard.authorization,
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
