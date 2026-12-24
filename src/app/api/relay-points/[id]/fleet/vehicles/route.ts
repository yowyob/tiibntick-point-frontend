import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Flotte du point relais (D-228) : les véhicules de sa propre antenne Kernel. Le Core fixe l'organisation et l'agence
 * d'après le point, jamais d'après le corps ; on ne laisse donc passer ici que les champs d'un véhicule.
 */
export const dynamic = "force-dynamic";
const FLEET = "/api/v1/gofp/relay-point-profiles/mine/fleet";
const STATUSES = new Set(["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED"]);

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const status = request.nextUrl.searchParams.get("status");
    const query = status && STATUSES.has(status) ? `?status=${status}` : "";
    const vehicles = await coreFetch<unknown[]>(`${FLEET}/vehicles${query}`, { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: vehicles ?? [] });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const body = {
      registrationNumber: b.registrationNumber, brand: b.brand, model: b.model, yearOfManufacture: b.yearOfManufacture,
      type: b.type, maxWeightKg: b.maxWeightKg, maxVolumeM3: b.maxVolumeM3, hasRefrigeration: b.hasRefrigeration ?? false,
    };
    const vehicle = await coreFetch<unknown>(`${FLEET}/vehicles`, { method: "POST", body: JSON.stringify(body), authorization: guard.authorization });
    return NextResponse.json({ success: true, data: vehicle }, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
