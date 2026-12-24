import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { toRelayPoint, type GofpRelayPointDTO } from "@/lib/bff/relayPoints";

// GET /api/relay-points/{id} — BFF: proxies to the Core Backend
// (GofpRelayPointProfileController: GET /{id}). The real GofpRelayPoint
// already carries the owner's contact fields denormalised (ownerFirstName/
// ownerLastName/ownerEmail/ownerPhone), so `includeManager=true` doesn't need
// a separate manager lookup like the mock did.
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authorization = forwardedAuth(request);
  try {
    const dto = await coreFetch<GofpRelayPointDTO>(
      `/api/v1/gofp/relay-point-profiles/${params.id}`,
      { authorization },
    );
    const base = await toRelayPoint(dto, authorization);

    const { searchParams } = new URL(request.url);
    const includeManager = searchParams.get("includeManager") === "true";
    const data = includeManager
      ? {
          ...base,
          ownerFirstName: dto.ownerFirstName,
          ownerLastName: dto.ownerLastName,
          ownerEmail: dto.ownerEmail,
          ownerPhone: dto.ownerPhone,
        }
      : base;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
