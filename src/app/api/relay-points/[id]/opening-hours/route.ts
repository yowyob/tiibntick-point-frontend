import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import { currentRelayPoint, ownedRelayPoint } from "@/lib/bff/mine";

/**
 * Horaires d'ouverture du point relais : `GET|PUT /api/v1/gofp/relay-point-profiles/mine/opening-hours`. Comme les colis
 * attendus, ils concernent le point COURANT de la session ; un autre point demande d'abord un changement de contexte (409).
 * Une ligne : { dayOfWeek: "MONDAY"…, openTime: "08:00", closeTime: "18:00", isClosed: false }.
 */
export const dynamic = "force-dynamic";

async function guarded(request: NextRequest, id: string): Promise<{ response: NextResponse } | { authorization: string }> {
  const authorization = forwardedAuth(request);
  if (!authorization) return { response: NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 }) };
  const point = await ownedRelayPoint(request, id);
  if (!point) return { response: NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 }) };
  const current = await currentRelayPoint(authorization);
  if (current?.id !== point.id) {
    return {
      response: NextResponse.json({ success: false, code: "NOT_CURRENT_POINT", error: "Passez d'abord à ce point relais" }, { status: 409 }),
    };
  }
  return { authorization };
}

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const g = await guarded(request, params.id);
    if ("response" in g) return g.response;
    const hours = await coreFetch<unknown[]>("/api/v1/gofp/relay-point-profiles/mine/opening-hours", { authorization: g.authorization });
    return NextResponse.json({ success: true, data: hours ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const week = await request.json().catch(() => null);
  if (!Array.isArray(week)) {
    return NextResponse.json({ success: false, error: "La semaine d'horaires est une liste" }, { status: 400 });
  }
  try {
    const g = await guarded(request, params.id);
    if ("response" in g) return g.response;
    const hours = await coreFetch<unknown[]>("/api/v1/gofp/relay-point-profiles/mine/opening-hours", {
      method: "PUT",
      authorization: g.authorization,
      body: JSON.stringify(week),
    });
    return NextResponse.json({ success: true, data: hours ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
