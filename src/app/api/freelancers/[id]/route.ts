// BFF route: proxies to PUT/DELETE /api/freelancers/{id}
// (GofpFreelancerController, tnt-go-freelancer-point-back-core).
// PUT accepts partial fields (FreelancerUpdateRequest).
// DELETE may 501 if unsupported server-side (deleteProfile use case can throw
// UnsupportedOperationException) — passed through as-is.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const data = await req.json();
    const freelancer = await coreFetch(`/api/freelancers/${params.id}`, {
      method: "PUT",
      body: JSON.stringify(data),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(freelancer);
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await coreFetch(`/api/freelancers/${params.id}`, {
      method: "DELETE",
      authorization: forwardedAuth(req),
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
