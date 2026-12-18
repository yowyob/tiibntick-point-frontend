// BFF route: proxies to the Core Backend's ClientController
// (tnt-go-freelancer-point-back-core). POST maps the registration form's
// field names to the real ClientDTO.
//
// TODO(core-connection): ClientDTO also requires photoCard and loyaltyStatus
// as non-blank. Neither is collected by the client registration form
// (src/app/inscription/page.tsx) today — the Core Backend will reject this
// with a 400 until the form collects them (or the backend DTO is relaxed).
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    const payload = {
      email: data.email,
      password: data.motDePasse ?? data.password,
      firstName: data.prenom ?? data.firstName,
      lastName: data.nom ?? data.lastName,
      phone: data.telephone ?? data.phone,
      nationalId: data.numeroCNI ?? data.nationalId,
      photoCard: data.photoCard,
      criminalRecord: data.criminalRecord,
      profilePhoto: data.profilePhoto,
      loyaltyStatus: data.loyaltyStatus,
    };
    const client = await coreFetch("/api/clients", {
      method: "POST",
      body: JSON.stringify(payload),
      authorization: forwardedAuth(req),
    });
    return NextResponse.json(client, { status: 201 });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
