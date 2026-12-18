// ----- ./src/app/api/announcements/[id]/route.ts -----
// BFF route: proxies to the Core Backend's /api/announcements/{id}
// (tnt-go-freelancer-point-back-core, AnnouncementController).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { flattenAnnouncement } from "@/lib/addressMapping";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const data = await coreFetch<any>(`/api/announcements/${params.id}`, {
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(flattenAnnouncement(data));
  } catch (error) {
    return coreErrorResponse(error);
  }
}

// Pass-through: `payload` must match AnnouncementRequestDTO's field names
// (title, recipientFirstName, ...) — built client-side today.
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const body = await req.json();
    const data = await coreFetch(`/api/announcements/${params.id}`, {
      method: "PUT",
      body: JSON.stringify(body),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(data);
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    await coreFetch(`/api/announcements/${params.id}`, {
      method: "DELETE",
      authorization: forwardedAuth(req),
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
