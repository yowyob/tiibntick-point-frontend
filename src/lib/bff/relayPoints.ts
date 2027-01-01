// Server-only BFF logic shared by src/app/api/relay-points/** route handlers.
// Maps the Core Backend's GofpRelayPoint (tnt-go-freelancer-point-back-core,
// GofpRelayPointProfileController) + its resolved Address (AddressController)
// onto the frontend's flat RelayPoint shape (src/types/relayPoint.ts).
import { coreFetch } from "@/lib/bff/coreBackend";
import type { RelayPoint, RelayPointStatusBackend } from "@/types/relayPoint";

export interface GofpRelayPointDTO {
  id: string;
  coreRelayPointId: string;
  coreFreelancerId: string;
  ownerFirstName?: string;
  ownerLastName?: string;
  ownerEmail?: string;
  ownerPhone?: string;
  name: string;
  status: RelayPointStatusBackend;
  isActive: boolean;
  rating?: number;
  totalDeposits: number;
  subscriptionId?: string;
  depositsUsed: number;
  maxDeposits?: number;
  storageLength?: number;
  storageWidth?: number;
  storageHeight?: number;
  storageDimensionUnit?: "m" | "cm" | "mm" | "in";
  postalAddressId?: string;
  physicalAccessAddressId?: string;
  /** Kernel (D-225) : réseau du propriétaire et antenne de ce point. */
  kernelOrganizationId?: string;
  kernelAgencyId?: string;
  parcelCapacity?: number;
  parcelsHeld?: number;
  freePlaces?: number;
  callerOwner?: boolean;
  callerRoles?: string[];
  createdAt?: string;
  updatedAt?: string;
}

interface AddressVODTO {
  street?: string;
  landmark?: string;
  quarter?: string;
  city: string;
  region?: string;
  country: string;
  postalCode?: string;
  coordinates?: { latitude: number; longitude: number };
}

interface AddressDTO {
  id: string;
  address: AddressVODTO;
  type: string;
}

async function resolveAddress(
  addressId: string | undefined,
  authorization: string | null,
): Promise<AddressDTO | null> {
  if (!addressId) return null;
  try {
    return await coreFetch<AddressDTO>(`/api/addresses/${addressId}`, { authorization });
  } catch {
    return null;
  }
}

/**
 * Maps a GofpRelayPoint + its resolved physical address to the frontend's
 * flat `RelayPoint` shape.
 *
 * TODO(core-connection, needs product decision): the backend has no `type`
 * (shop/pharmacy/kiosk/official_agency), no `capacity`/`currentLoad` (parcel
 * slot count — only deposit *quota*, which is a subscription concept, not
 * storage capacity), and no `handlingFee` (RelayPointPricingDTO exists but is
 * not wired to any controller yet). These are defaulted below until the
 * backend exposes them.
 */
export async function toRelayPoint(
  dto: GofpRelayPointDTO,
  authorization: string | null,
): Promise<RelayPoint> {
  const addr = await resolveAddress(dto.physicalAccessAddressId, authorization);
  const coords = addr?.address?.coordinates;
  return {
    id: dto.id,
    name: dto.name,
    type: "shop",
    country: addr?.address?.country ?? "",
    region: addr?.address?.region ?? "",
    city: addr?.address?.city ?? "",
    address: addr?.address?.street ?? addr?.address?.landmark ?? "",
    lieuDit: addr?.address?.landmark ?? "",
    latitude: coords?.latitude ?? 0,
    longitude: coords?.longitude ?? 0,
    freelancerId: dto.coreFreelancerId,
    openingHours: [],
    // La capacité vient du point du Core : places occupées + libres quand il les connaît, sinon celle déclarée.
    // La capacité déclarée par le propriétaire (D-185) d'abord ; à défaut, celle du relais du Core (occupées + libres).
    capacity:
      dto.parcelCapacity ?? (dto.parcelsHeld != null && dto.freePlaces != null ? dto.parcelsHeld + dto.freePlaces : 0),
    currentLoad: dto.parcelsHeld ?? dto.depositsUsed ?? 0,
    handlingFee: 0,
    kernelOrganizationId: dto.kernelOrganizationId,
    kernelAgencyId: dto.kernelAgencyId,
    isActive: dto.isActive,
    freePlaces: dto.freePlaces,
    myRole: dto.callerOwner != null || dto.callerRoles ? { owner: dto.callerOwner === true, roles: dto.callerRoles ?? [] } : undefined,
    status: dto.status,
    storageLength: dto.storageLength,
    storageWidth: dto.storageWidth,
    storageHeight: dto.storageHeight,
    storageDimensionUnit: dto.storageDimensionUnit as RelayPoint["storageDimensionUnit"],
  };
}

/** Fetches every active+approved relay point, resolving each one's address. */
export async function fetchRelayPointsWithAddress(
  authorization: string | null,
): Promise<RelayPoint[]> {
  const dtos = await coreFetch<GofpRelayPointDTO[]>(
    "/api/v1/gofp/relay-point-profiles/active-approved",
    { authorization },
  );
  return Promise.all(dtos.map((d) => toRelayPoint(d, authorization)));
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
