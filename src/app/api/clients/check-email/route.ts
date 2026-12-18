// BFF route: proxies to GET /api/clients/check-email (ClientController).
// Real backend returns a bare boolean body.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function GET(req: NextRequest) {
  try {
    const email = req.nextUrl.searchParams.get("email") ?? "";
    const exists = await coreFetch<boolean>(
      `/api/clients/check-email?email=${encodeURIComponent(email)}`,
      { authorization: forwardedAuth(req) },
    );
    return NextResponse.json(exists);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
