// Real backend flow, designed + wired 2026-11-12 (see RemindContexte.md
// "Conception onboarding devenir gérant Point Relais"):
//   1. POST /api/addresses — creates the relay point's physical address.
//   2. POST /api/v1/gofp/freelancer-profiles — upsert, client-supplied
//      coreFreelancerId (GofpFreelancerProfileController); coreUserId is
//      derived server-side from the caller's JWT, never from the request.
//   3. POST /api/v1/gofp/relay-point-profiles — upsert, client-supplied
//      coreRelayPointId, linked via coreFreelancerId from step 2. Starts in
//      status PENDING (backend default) — visible in
//      GET /api/relay-points/applications right away, awaiting admin
//      validation (AdminRelayPointController, fixed 2026-11-12).
// No new Core code needed — both profile endpoints were already real
// upserts, just never chained together from the frontend side.
//
// `manager.password`/`nationalId`/`nui` from the old mock shape are no
// longer used: authentication is the caller's existing Kernel session (this
// route requires a valid Authorization header), not a separate account
// created here.
import { NextRequest, NextResponse } from "next/server";
import type { RelayPointApplication } from "@/types/relayPoint";
import { coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";

interface AddressDTO {
  id: string;
}

interface GofpFreelancerDTO {
  coreFreelancerId: string;
}

interface GofpRelayPointDTO {
  id: string;
  createdAt: string;
}

function validateApplication(body: any): body is RelayPointApplication {
  return Boolean(
    body?.manager?.firstName &&
      body?.manager?.lastName &&
      body?.manager?.phone &&
      body?.manager?.email &&
      body?.businessName &&
      body?.type &&
      body?.country &&
      body?.region &&
      body?.city &&
      body?.address &&
      typeof body?.latitude === "number" &&
      typeof body?.longitude === "number" &&
      typeof body?.capacity === "number",
  );
}

export async function POST(request: NextRequest) {
  const authorization = forwardedAuth(request);
  if (!authorization) {
    return NextResponse.json(
      { success: false, error: "Connexion requise pour candidater" },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    if (!validateApplication(body)) {
      return NextResponse.json(
        { success: false, error: "Champs obligatoires manquants" },
        { status: 400 },
      );
    }

    const address = await coreFetch<AddressDTO>("/api/addresses", {
      method: "POST",
      authorization,
      body: JSON.stringify({
        type: "PRIMARY",
        address: {
          street: body.address,
          landmark: body.lieuDit || undefined,
          quarter: body.region,
          city: body.city,
          country: body.country,
          coordinates: { latitude: body.latitude, longitude: body.longitude },
        },
      }),
    });

    const coreFreelancerId = crypto.randomUUID();
    await coreFetch<GofpFreelancerDTO>("/api/v1/gofp/freelancer-profiles", {
      method: "POST",
      authorization,
      body: JSON.stringify({
        coreFreelancerId,
        commercialName: body.businessName,
      }),
    });

    const relayPoint = await coreFetch<GofpRelayPointDTO>("/api/v1/gofp/relay-point-profiles", {
      method: "POST",
      authorization,
      body: JSON.stringify({
        coreRelayPointId: crypto.randomUUID(),
        coreFreelancerId,
        ownerFirstName: body.manager.firstName,
        ownerLastName: body.manager.lastName,
        ownerEmail: body.manager.email,
        ownerPhone: body.manager.phone,
        name: body.businessName,
        physicalAccessAddressId: address.id,
        // D-185 : la capacité d'accueil déclarée ; `maxDeposits` est le quota commercial de l'abonnement, pas celle-ci
        parcelCapacity: body.capacity,
        storageLength: body.storageLength,
        storageWidth: body.storageWidth,
        storageHeight: body.storageHeight,
        storageDimensionUnit: body.storageDimensionUnit,
      }),
    });

    return NextResponse.json(
      { success: true, data: { id: relayPoint.id, submittedAt: relayPoint.createdAt } },
      { status: 201 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Données invalides";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
