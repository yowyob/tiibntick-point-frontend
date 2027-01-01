import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Livreurs du point à qui un envoi du guichet peut être confié d'emblée, avec leur disponibilité (AVAILABLE, BUSY,
 * PAUSED). Le Core décide (il faut pouvoir créer ET choisir) et ne renvoie ni téléphone ni e-mail.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const drivers = await coreFetch<unknown[]>("/api/v1/gofp/relay-point-profiles/mine/shipments/dispatch/drivers", { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: drivers ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
