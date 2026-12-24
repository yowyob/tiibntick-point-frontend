// app/api/relay-points/[id]/pricing/route.ts
// Real backend: GofpRelayPointPricingController (coreBackend/tnt-go-freelancer-point-back-core),
// added 2026-11-12 (see RemindContexte.md "Les 3 petits endpoints restants") —
// a NEW dedicated table (relay_point_pricing), not the pre-existing
// RelayPointPricingPolicy which was FK'd to the wrong table (vehicles).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import type { RelayPointPricingPolicy } from "@/types/relayPoint";

type PricingDTO = Omit<RelayPointPricingPolicy, "relayPointId" | "id" | "createdAt" | "updatedAt">;

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const dto = await coreFetch<PricingDTO>(
      `/api/v1/gofp/relay-point-profiles/${params.id}/pricing`,
      { authorization: forwardedAuth(req) },
    );
    const policy: RelayPointPricingPolicy = { ...dto, relayPointId: params.id };
    return NextResponse.json({ success: true, data: policy });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Policy not found";
    return NextResponse.json({ success: false, error: message }, { status: 404 });
  }
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const body = await req.json();
    const { relayPointId, id, createdAt, updatedAt, ...pricingBody } = body;
    const dto = await coreFetch<PricingDTO>(
      `/api/v1/gofp/relay-point-profiles/${params.id}/pricing`,
      { method: "PUT", body: JSON.stringify(pricingBody), authorization: forwardedAuth(req) },
    );
    const policy: RelayPointPricingPolicy = {
      ...dto,
      relayPointId: params.id,
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json({ success: true, data: policy });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mise à jour impossible";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
