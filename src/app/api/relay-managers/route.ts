// Real backend: GofpRelayManagerController (coreBackend/tnt-go-freelancer-point-back-core),
// added 2026-11-12 (see RemindContexte.md "Les 3 petits endpoints restants") —
// GET /api/v1/gofp/relay-managers. nationalId/nui aren't resolved by that
// endpoint (would need a further GofpUser join) — left blank rather than
// fabricated, same as the backend response.
import { NextResponse } from "next/server";
import { coreFetch } from "@/lib/bff/coreBackend";
import type { RelayPointManager } from "@/types/relayPoint";

interface RelayManagerDTO {
  id: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  nationalId: string | null;
  nui: string | null;
  managedRelayPointIds: string[];
}

export async function GET() {
  try {
    const managers = await coreFetch<RelayManagerDTO[]>("/api/v1/gofp/relay-managers");
    const data: Array<Omit<RelayPointManager, "password">> = managers.map((m) => ({
      id: m.id,
      firstName: m.firstName ?? "",
      lastName: m.lastName ?? "",
      fullName: `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim(),
      phone: m.phone ?? "",
      email: m.email ?? "",
      nationalId: m.nationalId ?? "",
      nui: m.nui ?? "",
      managedRelayPointIds: m.managedRelayPointIds,
    }));
    return NextResponse.json({ success: true, data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur interne";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
