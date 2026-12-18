// app/api/relay-points/applications/[id]/validate/route.ts
//
// Real backend: PUT /api/v1/admin/tnt-go-freelancer/relay-points/{id}/validate
// (AdminRelayPointController). Wired as soon as the controller stopped being
// a dead stub (2026-11-12, see RemindContexte.md "AdminRelayPointController
// réparé") — NOT YET DEPLOYED to https://tiibntick-core.yowyob.com at the
// time this route was written, so it will 404/error until the fix ships.
// Requires an admin JWT (RequirePermission gofp-admin:manage).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const body = await request.json();
    const { approved, reason } = body;
    if (typeof approved !== "boolean") {
      return NextResponse.json(
        { success: false, error: "Le champ 'approved' est requis" },
        { status: 400 },
      );
    }

    const query = new URLSearchParams({ approved: String(approved) });
    if (reason) query.set("reason", reason);

    await coreFetch(
      `/api/v1/admin/tnt-go-freelancer/relay-points/${params.id}/validate?${query}`,
      { method: "PUT", authorization: forwardedAuth(request) },
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Validation impossible";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
