"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import maplibregl, { type Map as MapLibreMap, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import axios from "@/lib/axios";
import { absolutizeStyle, circlePolygon, MAPS_PREFIX, routeCoordinates } from "@/lib/mapGeometry";
import { USER_STORAGE_KEY } from "@/context/AuthContext";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { useT } from "@/context/I18nContext";

/**
 * Carte vectorielle (MapLibre GL) alimentée par Yowyob Location & Maps, par le Core (D-226) :
 *   - le style vient de `GET /api/maps/style` (relais de ce front vers le Core) ; ses tuiles pointent vers ce même relais ;
 *   - chaque tuile porte le jeton de la personne connectée. Sans connexion, le fond n'est pas disponible : les repères
 *     et le trajet restent affichés sur un fond neutre.
 * Même interface que l'ancienne carte Leaflet.
 */
export interface MapMarker {
  id?: string;
  latitude?: number;
  longitude?: number;
  position?: [number, number]; // [latitude, longitude]
  label?: string;
  color?: string;
  popupContent?: ReactNode;
}

export interface MapViewProps {
  center: { latitude: number; longitude: number } | [number, number];
  zoom?: number;
  markers?: MapMarker[];
  route?: any;
  radiusKm?: number;
  className?: string;
  onMarkerClick?: (markerId: string) => void;
  onMapClick?: (latitude: number, longitude: number) => void;
}

const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef1f4" } }],
};

/** Jeton de la session en cours (le stockage est tenu à jour par le renouvellement de la session). */
function currentToken(): string | null {
  try {
    const user = JSON.parse(window.localStorage.getItem(USER_STORAGE_KEY) || "null");
    return typeof user?.token === "string" && user.token ? user.token.trim() : null;
  } catch {
    return null;
  }
}

function dot(color: string, selected: boolean): HTMLElement {
  const size = selected ? 32 : 28;
  const el = document.createElement("div");
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.08);cursor:pointer`;
  return el;
}

export default function MapView({
  center,
  zoom = 13,
  markers = [],
  route = null,
  radiusKm,
  className = "h-80 w-full rounded-xl",
  onMarkerClick,
  onMapClick,
}: MapViewProps) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [basemapDown, setBasemapDown] = useState(false);
  // Les rappels changent à chaque rendu du parent : la carte lit toujours les derniers sans être recréée.
  const clicks = useRef({ onMapClick, onMarkerClick });
  clicks.current = { onMapClick, onMarkerClick };

  const [lat, lon] = Array.isArray(center) ? center : [center.latitude, center.longitude];

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    const created = new maplibregl.Map({
      container: box.current,
      style: BLANK_STYLE,
      center: [lon, lat],
      zoom,
      attributionControl: { compact: true, customAttribution: "© OpenStreetMap · Yowyob Location & Maps" },
      transformRequest: (url) => {
        if (!url.includes(`${MAPS_PREFIX}/`)) return { url };
        const token = currentToken();
        return token ? { url, headers: { Authorization: `Bearer ${token}` } } : { url };
      },
    });
    map.current = created;
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    created.on("load", () => !cancelled && setReady(true));
    created.on("click", (e) => clicks.current.onMapClick?.(e.lngLat.lat, e.lngLat.lng));
    created.on("error", (e) => {
      const status = (e as any)?.error?.status;
      if (status === 401 || status === 403 || status === 502 || status === 503) setBasemapDown(true);
    });
    axios
      .get(`${MAPS_PREFIX}/style`)
      .then(({ data }) => {
        if (cancelled || !data?.sources) throw new Error("style");
        created.setStyle(absolutizeStyle(data, window.location.origin));
      })
      .catch(() => !cancelled && setBasemapDown(true));
    // Le jeton d'une session SSO dure ~15 min : le renouveler pendant que la carte est ouverte, sans quoi les tuiles
    // demandées plus tard seraient refusées. `freshAccessToken` ne fait rien tant que le jeton est valable.
    const keepFresh = window.setInterval(() => void freshAccessToken().catch(() => undefined), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(keepFresh);
      created.remove();
      map.current = null;
      setReady(false);
    };
    // La carte n'est créée qu'une fois ; le centre et les repères sont suivis par l'effet ci-dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const coords = routeCoordinates(route);
    const draw = () => {
      for (const id of ["route-casing", "route-line", "radius-fill", "radius-line"]) if (m.getLayer(id)) m.removeLayer(id);
      for (const id of ["tnt-route", "tnt-radius"]) if (m.getSource(id)) m.removeSource(id);
      if (typeof radiusKm === "number" && radiusKm > 0) {
        m.addSource("tnt-radius", {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circlePolygon(lat, lon, radiusKm)] } },
        });
        m.addLayer({ id: "radius-fill", type: "fill", source: "tnt-radius", paint: { "fill-color": "#ea580c", "fill-opacity": 0.08 } });
        m.addLayer({ id: "radius-line", type: "line", source: "tnt-radius", paint: { "line-color": "#ea580c", "line-width": 2 } });
      }
      if (coords.length > 1) {
        m.addSource("tnt-route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } } });
        m.addLayer({ id: "route-casing", type: "line", source: "tnt-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.9 } });
        m.addLayer({ id: "route-line", type: "line", source: "tnt-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ea580c", "line-width": 5 } });
      }
    };
    if (m.isStyleLoaded()) draw();
    else m.once("styledata", draw);

    const roots: Root[] = [];
    const placed = markers.flatMap((mk, i) => {
      const position: [number, number] | undefined = mk.position ?? (mk.latitude != null && mk.longitude != null ? [mk.latitude, mk.longitude] : undefined);
      if (!position || !position[0] || !position[1]) return [];
      const selected = mk.id === "selected";
      const marker = new maplibregl.Marker({ element: dot(mk.color ?? "#ea580c", selected), draggable: selected })
        .setLngLat([position[1], position[0]]);
      marker.getElement().addEventListener("click", (e) => {
        e.stopPropagation();
        clicks.current.onMarkerClick?.(mk.id ?? String(i));
      });
      marker.on("dragend", () => {
        const p = marker.getLngLat();
        clicks.current.onMapClick?.(p.lat, p.lng);
      });
      if (mk.popupContent || mk.label) {
        const popup = new maplibregl.Popup({ offset: 16 });
        if (mk.popupContent) {
          const holder = document.createElement("div");
          const root = createRoot(holder);
          root.render(<>{mk.popupContent}</>);
          roots.push(root);
          popup.setDOMContent(holder);
        } else {
          popup.setText(mk.label as string); // setText : jamais de HTML venu des données
        }
        marker.setPopup(popup);
      }
      return [marker.addTo(m)];
    });

    const points: Array<[number, number]> = [
      ...markers.flatMap((mk) => {
        const p = mk.position ?? (mk.latitude != null && mk.longitude != null ? [mk.latitude, mk.longitude] : undefined);
        return p && p[0] && p[1] ? [[p[1], p[0]] as [number, number]] : [];
      }),
      ...coords.map((c) => [c[0], c[1]] as [number, number]),
    ];
    if (points.length > 1) {
      const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0], points[0]));
      m.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
    } else {
      m.jumpTo({ center: [lon, lat], zoom });
    }
    return () => {
      placed.forEach((p) => p.remove());
      // Démonter après le rendu en cours : React interdit de démonter un arbre pendant qu'il se met à jour.
      setTimeout(() => roots.forEach((r) => r.unmount()), 0);
    };
  }, [ready, markers, route, radiusKm, lat, lon, zoom]);

  return (
    <div className={`relative ${className}`}>
      <div ref={box} className="h-full w-full" />
      {basemapDown && (
        <p role="status" className="pointer-events-none absolute bottom-2 left-2 rounded bg-panel/90 px-2 py-1 text-xs text-mute shadow">
          {t("map.basemap_unavailable")}
        </p>
      )}
    </div>
  );
}
