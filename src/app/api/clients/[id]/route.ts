// BFF route: proxies to PUT/DELETE /api/clients/{id} (ClientController).
// PUT is a full replace (ClientDTO), not a partial patch — callers must send
// the complete shape, not just the edited fields.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const data = await req.json();
    const client = await coreFetch(`/api/clients/${params.id}`, {
      method: "PUT",
      body: JSON.stringify(data),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(client);
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await coreFetch(`/api/clients/${params.id}`, {
      method: "DELETE",
      authorization: forwardedAuth(req),
    });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
