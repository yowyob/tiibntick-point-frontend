// ----- ./src/app/api/announcements/client/[clientId]/route.ts -----
// BFF route: proxies to the Core Backend's GET /api/announcements/client/{clientId}.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { flattenAnnouncement } from "@/lib/addressMapping";

export async function GET(
  req: NextRequest,
  { params }: { params: { clientId: string } },
) {
  try {
    const data = await coreFetch<any[]>(
      `/api/announcements/client/${params.clientId}`,
      { authorization: forwardedAuth(req) },
    );
    return NextResponse.json((data ?? []).map(flattenAnnouncement));
  } catch (error) {
    return coreErrorResponse(error);
  }
}
