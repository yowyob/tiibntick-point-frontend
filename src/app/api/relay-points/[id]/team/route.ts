import { NextRequest, NextResponse } from "next/server";
import { coreErrorResponse, coreFetch } from "@/lib/bff/coreBackend";
import { currentOwnedPoint } from "@/lib/bff/mine";

/**
 * Équipe du point relais : la liste et l'ajout d'un membre. Le Core décide des droits (propriétaire, gestionnaire) ;
 * on ne laisse passer ici que les champs d'un membre.
 */
export const dynamic = "force-dynamic";
const TEAM = "/api/v1/gofp/relay-point-profiles/mine/team";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const guard = await currentOwnedPoint(request, params.id);
    if (guard instanceof NextResponse) return guard;
    const members = await coreFetch<unknown[]>(TEAM, { authorization: guard.authorization });
    return NextResponse.json({ success: true, data: members ?? [] });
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
    const body = { email: b.email, driverId: b.driverId, roleCode: b.roleCode, contractType: b.contractType };
    const member = await coreFetch<unknown>(TEAM, { method: "POST", body: JSON.stringify(body), authorization: guard.authorization });
    return NextResponse.json({ success: true, data: member }, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
