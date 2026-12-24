import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/** Actions sur un véhicule de la flotte : seules celles de la liste passent (jamais un chemin libre vers le Core). */
export const dynamic = "force-dynamic";
const FLEET = "/api/v1/gofp/relay-point-profiles/mine/fleet/vehicles";
const ACTIONS: Record<string, string> = {
  driver: "driver",
  "driver-release": "driver/release",
  maintenance: "maintenance",
  "maintenance-complete": "maintenance/complete",
  retire: "retire",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string; vehicleId: string; action: string }> }
) {
  const params = await props.params;
  const path = ACTIONS[params.action];
  if (!path || !UUID.test(params.vehicleId)) return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    let body: Record<string, unknown> | undefined;
    if (params.action === "driver") body = { driverId: raw.driverId };
    if (params.action === "maintenance") {
      body = { maintenanceType: raw.maintenanceType, reason: raw.reason, scheduledDate: raw.scheduledDate, odometerThresholdKm: raw.odometerThresholdKm, technicianName: raw.technicianName };
    }
    const vehicle = await coreFetch<unknown>(`${FLEET}/${params.vehicleId}/${path}`, {
      method: "POST", authorization: guard.authorization, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return NextResponse.json({ success: true, data: vehicle });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
