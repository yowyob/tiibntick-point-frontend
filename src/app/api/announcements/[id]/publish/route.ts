// ----- ./src/app/api/announcements/[id]/publish/route.ts -----
// BFF route: proxies to the Core Backend's PATCH /api/announcements/{id}/publish.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const data = await coreFetch(`/api/announcements/${params.id}/publish`, {
      method: "PATCH",
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(data);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
