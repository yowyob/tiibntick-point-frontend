import { NextRequest, NextResponse } from "next/server";
import { capacityUpdateBody, checkCapacity } from "@/lib/bff/capacity";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { guardedCurrentPoint } from "@/lib/bff/currentPoint";
import { currentRelayPoint } from "@/lib/bff/mine";
import type { GofpRelayPointDTO } from "@/lib/bff/relayPoints";

/**
 * Capacité d'accueil du point relais (D-185) : `PUT /api/v1/gofp/relay-point-profiles/mine` avec `parcelCapacity`.
 * Elle dimensionne le relais du Core (places libres, refus « relais plein ») ; le propriétaire seul la change.
 * Jamais en dessous du nombre de colis déjà au point.
 */
export const dynamic = "force-dynamic";
const PATH = "/api/v1/gofp/relay-point-profiles/mine";

export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const input = (await request.json().catch(() => null)) as { capacity?: unknown } | null;
  try {
    const g = await guardedCurrentPoint(request, id);
    if ("response" in g) return g.response;
    const current = await currentRelayPoint(g.authorization);
    if (!current) return NextResponse.json({ success: false, error: "Point relais introuvable" }, { status: 404 });
    const check = checkCapacity(input?.capacity, current.parcelsHeld);
    if (!check.ok) {
      const error = check.code === "BELOW_HELD" ? `Le point garde ${check.held} colis : la capacité ne peut pas être inférieure.` : "Capacité invalide : un nombre entier de colis, de 1 à 10 000.";
      return NextResponse.json({ success: false, code: check.code, error }, { status: 422 });
    }
    const saved = await coreFetch<GofpRelayPointDTO>(PATH, { method: "PUT", authorization: g.authorization, body: JSON.stringify(capacityUpdateBody(current as unknown as Record<string, unknown>, check.capacity)) });
    const held = saved.parcelsHeld ?? current.parcelsHeld ?? 0;
    return NextResponse.json({ success: true, data: { capacity: saved.parcelCapacity ?? check.capacity, currentLoad: held, freePlaces: saved.freePlaces ?? Math.max((saved.parcelCapacity ?? check.capacity) - held, 0) } });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
