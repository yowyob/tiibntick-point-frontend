// ----- ./src/app/api/announcements/route.ts -----
// BFF route: proxies to the Core Backend's /api/announcements
// (tnt-go-freelancer-point-back-core, AnnouncementController).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { flattenAnnouncement } from "@/lib/addressMapping";

export async function GET(req: NextRequest) {
  try {
    const data = await coreFetch<any[]>("/api/announcements", {
      authorization: forwardedAuth(req),
    });
    return NextResponse.json((data ?? []).map(flattenAnnouncement));
  } catch (error) {
    return coreErrorResponse(error);
  }
}

// Pass-through: the request body must already be AnnouncementRequestDTO-shaped
// (see announcementService.createAnnouncement / deliveryFrontendService.orderDelivery,
// which build this shape client-side). Not re-validated/re-shaped here — there
// are currently two different callers building this body in two different ways
// (see RemindContexte.md, "doublon" note); resolving that is a product decision,
// not something this route silently picks a side on.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const data = await coreFetch("/api/announcements", {
      method: "POST",
      body: JSON.stringify(body),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
