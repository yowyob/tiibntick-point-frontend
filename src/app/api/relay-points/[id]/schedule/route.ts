import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { guardedCurrentPoint } from "@/lib/bff/currentPoint";
import { toCoreSchedule, toSchedule } from "@/lib/bff/schedule";

/**
 * Calendrier du point relais que le guichet applique (D-374) : `GET|PUT /api/v1/gofp/relay-point-profiles/mine/schedule`.
 * Horaires de la semaine avec fuseau (obligatoire dès qu'il y a des horaires), fermetures, ouvert maintenant, prochaine ouverture.
 * Écrire demande la permission `relay-point:manage`. Sans horaires déclarés, le relais est toujours ouvert.
 */
export const dynamic = "force-dynamic";
const PATH = "/api/v1/gofp/relay-point-profiles/mine/schedule";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  try {
    const g = await guardedCurrentPoint(request, id);
    if ("response" in g) return g.response;
    return NextResponse.json({ success: true, data: toSchedule(await coreFetch<unknown>(PATH, { authorization: g.authorization })) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const input = (await request.json().catch(() => null)) as { timezone?: unknown; hours?: unknown } | null;
  const body = Array.isArray(input?.hours) ? toCoreSchedule(typeof input?.timezone === "string" ? input.timezone : "", input.hours as never) : null;
  if (!body) return NextResponse.json({ success: false, error: "Horaires invalides : fuseau, heures HH:mm, fermeture après l'ouverture" }, { status: 400 });
  try {
    const g = await guardedCurrentPoint(request, id);
    if ("response" in g) return g.response;
    const saved = await coreFetch<unknown>(PATH, { method: "PUT", authorization: g.authorization, body: JSON.stringify(body) });
    return NextResponse.json({ success: true, data: toSchedule(saved) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
