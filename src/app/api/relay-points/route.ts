import { NextRequest, NextResponse } from "next/server";
import {
  createRelayPoint,
  findRelayPointManager,
  createRelayPointManager,
  getRelayPointManagerById,
} from "@/lib/relayData";
import { relayPointSchema } from "@/lib/schemas";
import { forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { fetchRelayPointsWithAddress, haversineKm } from "@/lib/bff/relayPoints";

// GET /api/relay-points — BFF: proxies to the Core Backend
// (tnt-go-freelancer-point-back-core, GofpRelayPointProfileController +
// AddressController). There is no geo radius search endpoint on the real
// backend: this handler fetches every active/approved relay point, resolves
// each one's physical address for lat/lng, then filters/sorts by distance
// here. N+1 on addresses, no server-side pagination — fine for a small relay
// network, revisit if it grows (see RemindContexte.md).
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const latitude = parseFloat(searchParams.get("latitude") ?? "");
  const longitude = parseFloat(searchParams.get("longitude") ?? "");

  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return NextResponse.json(
      { success: false, error: "latitude et longitude requis" },
      { status: 400 }
    );
  }

  const radiusKm = parseFloat(searchParams.get("radiusKm") ?? "5");
  const onlyAvailable = searchParams.get("onlyAvailable") === "true";

  try {
    const points = await fetchRelayPointsWithAddress(forwardedAuth(request));
    const results = points
      .map((p) => ({
        ...p,
        distanceKm: haversineKm(latitude, longitude, p.latitude, p.longitude),
      }))
      .filter((p) => p.distanceKm <= radiusKm)
      .filter((p) => !onlyAvailable || p.capacity === 0 || p.currentLoad < p.capacity)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return NextResponse.json({ success: true, data: results });
  } catch (error) {
    return coreErrorResponse(error);
  }
}

// POST /api/relay-points — TODO(core-connection, product decision needed):
// no real "partner application" workflow endpoint exists yet on the Core
// Backend (see RemindContexte.md). Left on the mock so nothing breaks.
export async function POST(request: NextRequest) {
  const adminToken = request.cookies.get("auth_token")?.value;
  if (!adminToken) {
    return NextResponse.json(
      { success: false, error: "Non autorisé — admin requis" },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);

  // Normalize admin-submitted application-shaped payloads (from the shared form)
  // The front-end uses `businessName` and `manager` fields; relayPointSchema expects `name` and owner* fields.
  let ownerFromManager: { name?: string; phone?: string; email?: string } | undefined;
  if (body?.businessName && typeof body?.managerId === "string") {
    const linked = getRelayPointManagerById(body.managerId);
    if (linked) {
      ownerFromManager = {
        name: linked.fullName || `${linked.firstName} ${linked.lastName}`,
        phone: linked.phone,
        email: linked.email ?? "",
      };
    }
  }

  const toValidate = (body && typeof body === "object")
    ? (body.businessName
        ? {
            name: body.businessName,
            type: body.type,
            country: body.country,
            region: body.region,
            city: body.city,
            address: body.address,
            lieuDit: body.lieuDit ?? "",
            latitude: Number(body.latitude),
            longitude: Number(body.longitude),
            ownerName: ownerFromManager?.name ?? (body.manager ? `${body.manager.firstName} ${body.manager.lastName}` : body.ownerName),
            ownerPhone: ownerFromManager?.phone ?? (body.manager ? body.manager.phone : body.ownerPhone),
            ownerEmail: ownerFromManager?.email ?? (body.manager ? body.manager.email ?? "" : body.ownerEmail ?? ""),
            openingHours: body.openingHours,
            capacity: Number(body.capacity),
            currentLoad: Number(body.currentLoad ?? 0),
            handlingFee: Number(body.handlingFee ?? 0),
            status: body.status,
            photos: body.photos,
          }
        : body)
    : body;

  const parsed = relayPointSchema.safeParse(toValidate);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(", "),
      },
      { status: 400 }
    );
  }

  // Ensure optional fields coming from the schema satisfy the RelayPoint runtime shape
  const payload = {
    ...parsed.data,
    lieuDit: parsed.data.lieuDit ?? "",
  };

  const point = createRelayPoint(payload as any);

  const managerId = typeof body?.managerId === "string" ? body.managerId : undefined;
  const managerPayload = body?.manager;
  let manager;

  if (managerId) {
    manager = getRelayPointManagerById(managerId);
    if (!manager) {
      return NextResponse.json(
        { success: false, error: "Gestionnaire introuvable" },
        { status: 400 }
      );
    }
  } else if (
    managerPayload &&
    managerPayload.firstName &&
    managerPayload.lastName &&
    managerPayload.phone &&
    managerPayload.email
  ) {
    manager = findRelayPointManager({
      email: managerPayload.email,
      phone: managerPayload.phone,
    });
    if (!manager) {
      manager = createRelayPointManager({
      ...managerPayload,
      nationalId: "ADMIN-CREATED",
      nui: "ADMIN-CREATED",
      });
    }
  }

  if (manager) {
    if (!manager.managedRelayPointIds.includes(point.id)) {
      manager.managedRelayPointIds.push(point.id);
    }
    point.freelancerId = manager.id;
  }

  return NextResponse.json({ success: true, data: point }, { status: 201 });
}
