import type { Place } from "@/types/team";

/**
 * Les entrées de l'espace gestionnaire et la permission du Core qui les ouvre. Seul le Core décide (il répond 403) ;
 * on ne fait ici que masquer ce que l'appelant ne pourra pas utiliser. Sans réponse sur la place (Core muet, ancien
 * Core), tout reste visible : mieux vaut un refus clair du Core qu'un menu vidé.
 */
export const VIEW_PERMISSION: Record<string, string | "owner"> = {
  stock: "relay-point:read",
  unretrieved: "relay-point:read",
  expected: "relay-point:read",
  shipments: "relay-point-shipment:create",
  fleet: "relay-point-fleet:read",
  hours: "relay-point:read",
  pricing: "relay-point:read",
  team: "relay-point-team:read",
};

/** `ressource:action`, `ressource:*` et `*` : la même règle que le Core. */
export function holds(permissions: string[], needed: string): boolean {
  const [resource] = needed.split(":");
  return permissions.some((p) => p === "*" || p === needed || p === `${resource}:*`);
}

export function canSee(place: Place | null | undefined, view: string | null): boolean {
  if (!view || !place) return true;
  const needed = VIEW_PERMISSION[view];
  if (!needed) return true;
  return needed === "owner" ? place.owner : holds(place.permissions, needed);
}

/** Peut-il agir (et pas seulement voir) ? Sert à cacher les boutons d'écriture. */
export const can = (place: Place | null | undefined, permission: string): boolean =>
  !place || holds(place.permissions, permission);
