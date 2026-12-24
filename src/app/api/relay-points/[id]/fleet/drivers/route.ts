import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/** Recherche de livreurs agréés par nom (`q`) pour choisir un conducteur, ou conducteurs actuels de la flotte (`assigned=1`) ; sans coordonnées. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const search = request.nextUrl.searchParams;
    const query = search.get("assigned") === "1" ? "assigned=true" : `q=${encodeURIComponent((search.get("q") ?? "").slice(0, 60))}`;
    const drivers = await coreFetch<unknown[]>(`/api/v1/gofp/relay-point-profiles/mine/fleet/drivers?${query}`, { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: drivers ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
