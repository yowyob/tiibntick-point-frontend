import type { Place } from "@/types/team";

/**
 * Le rôle de la personne sur son point courant, tel que le Core le dit (`/mine/place`) : propriétaire, et/ou un rôle
 * d'équipe. Dans l'ordre du plus large au plus étroit, chacun une fois ; un code inconnu n'est jamais affiché tel quel.
 */
export const PLACE_ROLE_ORDER = ["OWNER", "RELAY_POINT_MANAGER", "RELAY_OPERATOR", "RELAY_POINT_DRIVER"] as const;
export type PlaceRole = (typeof PLACE_ROLE_ORDER)[number];

export function placeRoles(place: Place | null | undefined): PlaceRole[] {
  if (!place) return [];
  const held = new Set<string>(place.roles ?? []);
  if (place.owner || held.has("RELAY_POINT_OWNER")) held.add("OWNER");
  return PLACE_ROLE_ORDER.filter((r) => held.has(r));
}
