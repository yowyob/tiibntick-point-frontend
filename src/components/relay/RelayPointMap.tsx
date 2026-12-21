"use client";

import dynamic from "next/dynamic";
import type { RelayPointSearchResult } from "@/types/relayPoint";
import { useT } from "@/context/I18nContext";
import type { MapMarker } from "@/components/MapView";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="skeleton h-80 w-full rounded-xl" />
  ),
});

interface RelayPointMapProps {
  points: RelayPointSearchResult[];
  center: { latitude: number; longitude: number };
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onCenterChange?: (coords: { latitude: number; longitude: number }) => void;
  radiusKm?: number;
  className?: string;
  zoom?: number;
}

export default function RelayPointMap({ points, center, selectedId, onSelect, onCenterChange, radiusKm, className = "h-80 w-full", zoom = 13 }: RelayPointMapProps) {
  const t = useT();
  // Vert = encore de la place, rouge = complet (les mêmes teintes d'état que partout dans TiiBnTick).
  const relayMarkers: MapMarker[] = points.map((p) => {
    const isFull = p.capacity > 0 && p.currentLoad >= p.capacity;
    return {
      id: p.id,
      latitude: p.latitude,
      longitude: p.longitude,
      color: isFull ? "#b42318" : "#1f7a4d",
      label: p.name,
      popupContent: (
        <div className="p-1 text-sm">
          <p className="mb-1 border-b font-semibold">{p.name}</p>
          <p className={isFull ? "font-semibold text-red-700" : "text-green-700"}>
            {isFull ? t("relay.capacity.full") : p.freePlaces != null ? t("relay.free_places", { n: p.freePlaces }) : t("relay.capacity.available")}
          </p>
        </div>
      ),
    };
  });
  const centerMarker: MapMarker = { id: "selected", latitude: center.latitude, longitude: center.longitude, label: t("relay.search_center"), color: "#2b5fa8", popupContent: <div className="text-sm font-medium">{t("relay.search_center")}</div> };
  return (
    <MapView
      center={center}
      zoom={zoom}
      markers={[centerMarker, ...relayMarkers]}
      radiusKm={radiusKm}
      className={className}
      onMarkerClick={(id) => { if (id !== "selected") onSelect?.(id); }}
      onMapClick={(latitude, longitude) => onCenterChange?.({ latitude, longitude })}
    />
  );
}
