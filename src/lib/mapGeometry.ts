/** Fonctions pures de la carte (testables sans navigateur) — voir components/MapView.tsx. */

/** Où le relais de ce front (src/app/api/maps) répond aux requêtes de carte. */
export const MAPS_PREFIX = "/api/maps";
const CORE_MAPS_PREFIX = "/api/v1/gofp/maps/";

/** Coordonnées [longitude, latitude] d'un trajet, sous les formes que les écrans fournissent ; [] si illisible. */
export function routeCoordinates(routeData: any): number[][] {
  if (!routeData) return [];
  try {
    if (routeData.type === "Feature" && routeData.geometry?.coordinates) return routeData.geometry.coordinates;
    if (routeData.geometry?.coordinates) return routeData.geometry.coordinates;
    if (routeData.routes?.[0]?.geometry?.coordinates) return routeData.routes[0].geometry.coordinates;
    if (Array.isArray(routeData.coordinates)) return routeData.coordinates;
  } catch {
    /* géométrie illisible : pas de trait */
  }
  return [];
}

/**
 * Le style du Core donne des tuiles sous `/api/v1/gofp/maps/...` : elles passent par le relais de ce front, avec une adresse
 * ABSOLUE (les workers de la carte n'acceptent pas les adresses relatives). Les autres adresses restent telles quelles.
 */
export function absolutizeStyle(style: any, origin: string): any {
  const next = JSON.parse(JSON.stringify(style));
  for (const source of Object.values<any>(next.sources ?? {})) {
    if (Array.isArray(source.tiles)) {
      source.tiles = source.tiles.map((u: string) =>
        u.startsWith(CORE_MAPS_PREFIX) ? `${origin}${MAPS_PREFIX}/${u.slice(CORE_MAPS_PREFIX.length)}` : u,
      );
    }
  }
  return next;
}

/** Polygone approchant un cercle de `radiusKm` autour d'un point (paires [longitude, latitude], anneau fermé). */
export function circlePolygon(lat: number, lon: number, radiusKm: number, steps = 64): number[][] {
  const ring: number[][] = [];
  const dLat = radiusKm / 110.574;
  const dLon = radiusKm / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  ring.push(ring[0]);
  return ring;
}
