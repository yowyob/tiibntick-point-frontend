// BFF route: proxies to GET /api/clients/check-national-id (ClientController).
// Real path/param is "nationalId", not the mock's "check-cni"/"cni". Real
// backend returns a bare boolean body.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function GET(req: NextRequest) {
  try {
    const nationalId = req.nextUrl.searchParams.get("nationalId") ?? "";
    const exists = await coreFetch<boolean>(
      `/api/clients/check-national-id?nationalId=${encodeURIComponent(nationalId)}`,
      { authorization: forwardedAuth(req) },
    );
    return NextResponse.json(exists);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
