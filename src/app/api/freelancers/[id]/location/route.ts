// BFF route: proxies to PATCH /api/freelancers/{id}/location
// (FreelancerLocationController, tnt-go-freelancer-point-back-core).
// TODO(core-connection): the Core Backend rejects this with 403 unless {id}
// equals the JWT's own securityContext.userId() — verify once live whether
// that's the freelancer id (user.deliveryPersonId, used by LocationTracker.tsx)
// or the person/user id.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { latitude, longitude } = await req.json();
    const result = await coreFetch(`/api/freelancers/${params.id}/location`, {
      method: "PATCH",
      body: JSON.stringify({ latitude, longitude }),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(result);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
