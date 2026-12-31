import { NextRequest, NextResponse } from "next/server";
import { coreFetch, coreErrorResponse, forwardedAuth } from "@/lib/bff/coreBackend";
import type { RelayPoint, RelayPointStatusBackend } from "@/types/relayPoint";
import { pictureSrc } from "@/lib/pictures";

/**
 * GET /api/relay-points?latitude&longitude&radiusKm&onlyAvailable — les points relais ouverts au dépôt près d'une position,
 * du plus proche au plus éloigné. C'est le Core qui cherche (GET /api/v1/gofp/relay-point-profiles/nearby, D-227) :
 * il rend déjà l'adresse, les coordonnées et la place libre, sans une requête d'adresse par point et sans filtrer ici.
 * Ouverte aux visiteurs (D-402) : pas de jeton exigé. Les points pleins n'y figurent pas (le Core les écarte) : `onlyAvailable=false` n'en montre donc pas davantage.
 */
interface NearbyDTO {
  relayPoint: {
    id: string;
    coreRelayPointId?: string;
    name: string;
    rating?: number;
    street?: string;
    quarter?: string;
    city?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
    storageLength?: number;
    storageWidth?: number;
    storageHeight?: number;
    storageDimensionUnit?: "cm" | "m";
    parcelCapacity?: number;
    freePlaces?: number;
    /** D-403 : les images du point (six au plus), devanture en premier. */
    photoUrls?: string[];
  };
  distanceKm: number;
}

function toResult(n: NearbyDTO): RelayPoint & { distanceKm: number } {
  const r = n.relayPoint;
  const capacity = r.parcelCapacity ?? 0;
  return {
    id: r.id,
    name: r.name,
    type: "shop",
    country: "",
    region: "",
    city: r.city ?? "",
    address: r.street ?? r.landmark ?? "",
    lieuDit: r.landmark ?? "",
    latitude: r.latitude ?? 0,
    longitude: r.longitude ?? 0,
    freelancerId: "",
    openingHours: [],
    capacity,
    currentLoad: r.freePlaces != null && capacity ? Math.max(capacity - r.freePlaces, 0) : 0,
    handlingFee: 0,
    status: "APPROVED" as RelayPointStatusBackend,
    storageLength: r.storageLength,
    storageWidth: r.storageWidth,
    storageHeight: r.storageHeight,
    storageDimensionUnit: r.storageDimensionUnit,
    freePlaces: r.freePlaces,
    photos: (r.photoUrls ?? []).map(pictureSrc).filter((u): u is string => !!u),
    distanceKm: n.distanceKm,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const latitude = parseFloat(searchParams.get("latitude") ?? "");
  const longitude = parseFloat(searchParams.get("longitude") ?? "");
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return NextResponse.json({ success: false, error: "latitude et longitude requis" }, { status: 400 });
  }
  const radiusKm = parseFloat(searchParams.get("radiusKm") ?? "5");
  const query = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    radiusKm: String(Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 5),
    limit: "50",
  });
  try {
    // D-402: the search is open to visitors (no token). The Core caps it per client address, so the visitor's address
    // is passed on: without it every visitor of this site would share the address of this server.
    const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const found = await coreFetch<NearbyDTO[]>(`/api/v1/gofp/relay-point-profiles/nearby?${query}`, {
      authorization: forwardedAuth(request),
      ...(visitor ? { headers: { "X-Forwarded-For": visitor } } : {}),
    });
    return NextResponse.json({ success: true, data: (found ?? []).map(toResult) });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
