// ----- ./src/app/api/announcements/[id]/assign/route.ts -----
// BFF route: proxies to the Core Backend's POST /api/announcements/{id}/assign
// {freelancerId} — legacy branch of AssignFreelancerRequestDTO (no responseId/
// clientId needed). Not called by any current page today.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const body = await req.json();
    const data = await coreFetch(`/api/announcements/${params.id}/assign`, {
      method: "POST",
      body: JSON.stringify(body),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(data);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
