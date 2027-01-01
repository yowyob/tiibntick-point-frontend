// Server-only: la capacité d'accueil d'un point relais (D-185 : « combien de colis le relais peut tenir à la fois »),
// déclarée à la candidature et modifiable par son propriétaire. Ce n'est PAS `maxDeposits`, le quota commercial de
// l'abonnement, que la candidature remplissait à sa place (d'où une capacité déclarée à 300 et 10 places affichées).
// Le Core refuse au-delà de 10 000 (GofpRelayPointService.MAX_PARCEL_CAPACITY).
export const MAX_PARCEL_CAPACITY = 10_000;

export type CapacityCheck = { ok: true; capacity: number } | { ok: false; code: "INVALID_CAPACITY" | "BELOW_HELD"; held?: number };

/** Une capacité valide : entier de 1 à 10 000, et pas en dessous du nombre de colis déjà au point. */
export function checkCapacity(value: unknown, parcelsHeld: number | null | undefined): CapacityCheck {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_PARCEL_CAPACITY) return { ok: false, code: "INVALID_CAPACITY" };
  const held = Number(parcelsHeld ?? 0);
  if (Number.isFinite(held) && held > n) return { ok: false, code: "BELOW_HELD", held };
  return { ok: true, capacity: n };
}

/**
 * Le corps de `PUT …/mine` : le point tel que le Core le connaît, avec la seule capacité changée. Le Core enregistre le
 * corps tel quel (il ne reprend de l'existant que certains champs) : envoyer moins effacerait le reste. Les champs
 * calculés à la lecture n'en font pas partie.
 */
export function capacityUpdateBody(current: Record<string, unknown>, capacity: number): Record<string, unknown> {
  const { parcelsHeld: _held, freePlaces: _free, ...rest } = current;
  void _held; void _free;
  return { ...rest, parcelCapacity: capacity };
}
