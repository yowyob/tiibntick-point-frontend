// BFF-only shape mapping between the Core Backend's AnnouncementResponseDTO/
// AddressDTO (tnt-go-freelancer-point-back-core, AnnouncementController) and
// the flat shape used by the frontend. Shared by the announcement-related
// route handlers under src/app/api/announcements/**.

/**
 * Converts the flat address shape used across the UI (street/city/.../latitude/longitude)
 * into the real backend's AddressDTO{type, address:{..., coordinates:{latitude,longitude}}}.
 * The backend's Address value object requires `city` + `country`, and at least one of
 * `street`/`landmark` — country defaults to "Cameroun" (the app has no other market today)
 * and `landmark` falls back to the city name when no street is known.
 */
export function toAddressDTO(addr: any, type: "PRIMARY" | "SECONDARY" = "PRIMARY") {
  if (!addr) return undefined;
  const hasStreet = !!addr.street;
  return {
    type,
    address: {
      street: hasStreet ? addr.street : undefined,
      landmark: hasStreet ? undefined : addr.city || addr.district || "Non précisé",
      quarter: addr.district,
      city: addr.city || "Non précisé",
      country: addr.country || "Cameroun",
      coordinates:
        addr.latitude != null && addr.longitude != null
          ? { latitude: addr.latitude, longitude: addr.longitude }
          : undefined,
    },
  };
}

/** Inverse of toAddressDTO — flattens the backend's nested AddressDTO for the UI. */
export function fromAddressDTO(dto: any): any | undefined {
  if (!dto?.address) return undefined;
  return {
    street: dto.address.street,
    district: dto.address.quarter,
    city: dto.address.city,
    country: dto.address.country,
    latitude: dto.address.coordinates?.latitude,
    longitude: dto.address.coordinates?.longitude,
  };
}

/** Flattens pickupAddress/deliveryAddress on a raw AnnouncementResponseDTO from the backend. */
export function flattenAnnouncement(a: any): any {
  return {
    ...a,
    pickupAddress: fromAddressDTO(a.pickupAddress) ?? a.pickupAddress,
    deliveryAddress: fromAddressDTO(a.deliveryAddress) ?? a.deliveryAddress,
  };
}
