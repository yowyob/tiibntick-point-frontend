// ----- ./src/app/api/announcements/[id]/subscriptions/route.ts -----
// BFF route: proxies to the Core Backend's GET /api/announcements/{id}/subscriptions
// (freelancer candidatures for one announcement).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const data = await coreFetch<any[]>(
      `/api/announcements/${params.id}/subscriptions`,
      { authorization: forwardedAuth(req) },
    );
    return NextResponse.json(data ?? []);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
