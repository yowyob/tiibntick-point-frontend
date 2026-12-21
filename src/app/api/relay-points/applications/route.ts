import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import { RelayPointStatusBackend, type StoredRelayPointApplication } from "@/types/relayPoint";

// Candidatures de points relais (usage des administrateurs ; l'outil d'administration vit dans l'application Entry).
// Core : GET /api/v1/gofp/relay-point-profiles/by-status/{status} (réservé au personnel : le Core vérifie le jeton transmis).
interface RelayPointDetailsDTO {
  id: string;
  coreFreelancerId?: string | null;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  name: string | null;
  status: string | null;
  isActive: boolean;
  parcelCapacity?: number | null;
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
    capacity: dto.parcelCapacity ?? dto.maxDeposits ?? 0,
    handlingFee: 0,
  };
}

const STATUSES = new Set(["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "REVOKED"]);

export async function GET(request: NextRequest) {
  const authorization = forwardedAuth(request);
  if (!authorization) {
    return NextResponse.json({ success: false, error: "Connexion requise" }, { status: 401 });
  }
  const asked = (new URL(request.url).searchParams.get("status") ?? "PENDING").toUpperCase();
  if (!STATUSES.has(asked)) {
    return NextResponse.json({ success: false, error: "Statut inconnu" }, { status: 400 });
  }
  try {
    const details = await coreFetch<RelayPointDetailsDTO[]>(`/api/v1/gofp/relay-point-profiles/by-status/${asked}`, { authorization });
    return NextResponse.json({ success: true, data: details.map(toStoredApplication) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
