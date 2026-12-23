import axios from "@/lib/axios";
import { MAPS_PREFIX } from "@/lib/mapGeometry";

/**
 * Cartographie Yowyob Location & Maps, par le Core (D-226) : le navigateur n'appelle que le relais de ce front
 * (`/api/maps/**`), qui transmet au Core avec le jeton de la personne connectée.
 */
export interface PlaceSuggestion {
  label: string;
  ref?: string;
  lat?: number;
  lon?: number;
  category?: string;
  address?: string;
}

/** Suggestions de lieux pendant la frappe, proches de `near` quand on la connaît. */
export async function autocompletePlaces(prefix: string, near?: { lat: number; lon: number }): Promise<PlaceSuggestion[]> {
  const q = prefix.trim();
  if (q.length < 2) return [];
  const { data } = await axios.get<PlaceSuggestion[]>(`${MAPS_PREFIX}/autocomplete`, {
    params: { prefix: q, lat: near?.lat, lon: near?.lon },
  });
  return Array.isArray(data) ? data : [];
}

/** Recherche complète (Entrée, « voir plus ») : mêmes lieux que la saisie, avec filtres facultatifs de catégorie et de rayon. */
export async function searchPlaces(query: string, near?: { lat: number; lon: number }, category?: string, radiusMeters?: number): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { data } = await axios.get<PlaceSuggestion[]>(`${MAPS_PREFIX}/search`, {
    params: { query: q, lat: near?.lat, lon: near?.lon, category, radiusMeters },
  });
  return Array.isArray(data) ? data : [];
}

/** Lieux autour d'une position (1 km par défaut, 20 km au plus). */
export async function nearbyPlaces(lat: number, lon: number, radiusMeters = 1000): Promise<PlaceSuggestion[]> {
  const { data } = await axios.get<PlaceSuggestion[]>(`${MAPS_PREFIX}/nearby`, { params: { lat, lon, radiusMeters } });
  return Array.isArray(data) ? data : [];
}

/** L'adresse la plus proche d'un point, ou null (rien à proximité, ou carte indisponible). */
export async function reverseGeocode(lat: number, lon: number): Promise<{ address: string; lat: number; lon: number } | null> {
  try {
    const { data } = await axios.get(`${MAPS_PREFIX}/reverse`, { params: { lat, lon }, validateStatus: (s) => s === 200 });
    return data && typeof data === "object" && typeof (data as any).address === "string" ? (data as any) : null;
  } catch {
    return null;
  }
}
