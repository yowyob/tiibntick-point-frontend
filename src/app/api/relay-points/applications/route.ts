import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import { RelayPointStatusBackend, type StoredRelayPointApplication } from "@/types/relayPoint";

// Real backend: AdminRelayPointController (coreBackend/tnt-go-freelancer-point-back-core).
// Was wired as soon as the controller stopped being a dead stub (2026-11-12,
// see RemindContexte.md "AdminRelayPointController réparé") — NOT YET
// DEPLOYED to https://tiibntick-core.yowyob.com at the time this route was
// written, so it will 404/error until the fix ships. Requires an admin JWT
// (RequirePermission gofp-admin:manage).
//
// RelayPointDetailsResponse has no `manager`/`type`/`country`/`region`/`city`
// fields (only ownerFirstName/LastName/Email/Phone and an addressId) — those
// are left blank below rather than fabricated. A real address lookup could
// fill country/region/city later if the admin UI needs them.
interface RelayPointDetailsDTO {
  id: string;
  freelancerId: string | null;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  name: string | null;
  status: string | null;
  isActive: boolean;
  addressId: string | null;
  maxDeposits: number | null;
  createdAt: string | null;
}

function toStoredApplication(dto: RelayPointDetailsDTO): StoredRelayPointApplication {
  return {
    id: dto.id,
    submittedAt: dto.createdAt ?? "",
    status: (dto.status as RelayPointStatusBackend) ?? RelayPointStatusBackend.PENDING,
    manager: {
      firstName: dto.ownerFirstName ?? "",
      lastName: dto.ownerLastName ?? "",
      phone: dto.ownerPhone ?? "",
      email: dto.ownerEmail ?? "",
      password: "",
    },
    businessName: dto.name ?? "",
    type: "shop",
    country: "",
    region: "",
    city: "",
    address: "",
    lieuDit: "",
    latitude: 0,
    longitude: 0,
    capacity: dto.maxDeposits ?? 0,
    handlingFee: 0,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const authorization = forwardedAuth(request);

    const path = status
      ? `/api/v1/admin/tnt-go-freelancer/relay-points?status=${encodeURIComponent(status)}`
      : "/api/v1/admin/tnt-go-freelancer/relay-points/pending";

    const details = await coreFetch<RelayPointDetailsDTO[]>(path, { authorization });
    return NextResponse.json({ success: true, data: details.map(toStoredApplication) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur interne";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
