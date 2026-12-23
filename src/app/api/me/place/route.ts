import { NextRequest, NextResponse } from "next/server";
import { CoreBackendError, coreErrorResponse, coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";

/** Ce que l'appelant est sur son point courant (propriétaire ou non, rôles, permissions) : null quand il n'a pas de point. */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  try {
    const place = await coreFetch<unknown>("/api/v1/gofp/relay-point-profiles/mine/place", { authorization });
    return NextResponse.json({ success: true, data: place ?? null });
  } catch (error) {
    if (error instanceof CoreBackendError && error.status === 404) return NextResponse.json({ success: true, data: null });
    return coreErrorResponse(error);
  }
}
