// ----- ./src/app/api/announcements/[id]/respond/route.ts -----
// BFF route: proxies to the Core Backend's POST /api/announcements/{id}/respond
// (freelancer candidature / "UC8: Request a delivery"). Returns the updated
// AnnouncementResponseDTO (201) — deliveryFrontendService.requestDelivery
// discards it and synthesizes its own DeliverRequest shape for its caller.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const body = await req.json();
    const data = await coreFetch(`/api/announcements/${params.id}/respond`, {
      method: "POST",
      body: JSON.stringify(body),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
