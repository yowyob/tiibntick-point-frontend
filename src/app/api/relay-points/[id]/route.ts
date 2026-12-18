import { NextRequest, NextResponse } from "next/server";
import {
  getRelayPointById,
  updateRelayPoint,
  deleteRelayPoint,
} from "@/lib/relayData";
import { relayPointUpdateSchema } from "@/lib/schemas";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { toRelayPoint, type GofpRelayPointDTO } from "@/lib/bff/relayPoints";

// GET /api/relay-points/{id} — BFF: proxies to the Core Backend
// (GofpRelayPointProfileController: GET /{id}). The real GofpRelayPoint
// already carries the owner's contact fields denormalised (ownerFirstName/
// ownerLastName/ownerEmail/ownerPhone), so `includeManager=true` doesn't need
// a separate manager lookup like the mock did.
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const authorization = forwardedAuth(request);
  try {
    const dto = await coreFetch<GofpRelayPointDTO>(
      `/api/v1/gofp/relay-point-profiles/${params.id}`,
      { authorization },
    );
    const base = await toRelayPoint(dto, authorization);

    const { searchParams } = new URL(request.url);
    const includeManager = searchParams.get("includeManager") === "true";
    const data = includeManager
      ? {
          ...base,
          ownerFirstName: dto.ownerFirstName,
          ownerLastName: dto.ownerLastName,
          ownerEmail: dto.ownerEmail,
          ownerPhone: dto.ownerPhone,
        }
      : base;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const adminToken = request.cookies.get("auth_token")?.value;
  if (!adminToken) {
    return NextResponse.json(
      { success: false, error: "Non autorisé — admin requis" },
      { status: 401 }
    );
  }

  const existing = getRelayPointById(params.id);
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Point relais introuvable" },
      { status: 404 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = relayPointUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(", "),
      },
      { status: 400 }
    );
  }

  const updated = updateRelayPoint(params.id, parsed.data as any);
  return NextResponse.json({ success: true, data: updated });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const adminToken = request.cookies.get("auth_token")?.value;
  if (!adminToken) {
    return NextResponse.json(
      { success: false, error: "Non autorisé — admin requis" },
      { status: 401 }
    );
  }

  const result = deleteRelayPoint(params.id);
  if (!result.deleted) {
    return NextResponse.json(
      { success: false, error: result.error ?? "Suppression impossible" },
      { status: result.error === "Point relais introuvable" ? 404 : 409 }
    );
  }

  return NextResponse.json({ success: true });
}
