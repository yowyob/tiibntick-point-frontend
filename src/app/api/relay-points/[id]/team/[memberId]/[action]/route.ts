import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/** Retirer un membre ou changer son rôle : seules ces deux actions passent (jamais un chemin libre vers le Core). */
export const dynamic = "force-dynamic";
const TEAM = "/api/v1/gofp/relay-point-profiles/mine/team";
const ACTIONS = new Set(["revoke", "role"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string; memberId: string; action: string }> }
) {
  const params = await props.params;
  if (!ACTIONS.has(params.action) || !UUID.test(params.memberId)) {
    return NextResponse.json({ success: false, error: "Introuvable" }, { status: 404 });
  }
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    if (params.action === "revoke") {
      await coreFetch<unknown>(`${TEAM}/${params.memberId}/revoke`, { method: "POST", authorization: guard.authorization });
      return NextResponse.json({ success: true, data: null });
    }
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const member = await coreFetch<unknown>(`${TEAM}/${params.memberId}/role`, {
      method: "POST", body: JSON.stringify({ roleCode: raw.roleCode, contractType: raw.contractType }), authorization: guard.authorization,
    });
    return NextResponse.json({ success: true, data: member });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
