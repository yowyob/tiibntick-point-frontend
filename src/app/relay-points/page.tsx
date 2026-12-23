"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { List, Map as MapIcon, Navigation, Plus } from "lucide-react";
import { searchRelayPoints } from "@/services/relayPointService";
import type { RelayPointSearchResult } from "@/types/relayPoint";
import RelayPointMap from "@/components/relay/RelayPointMap";
import RelayPointList from "@/components/relay/RelayPointList";
import { PlaceSearch } from "@/components/PlaceSearch";
import { PublicShell } from "@/components/shell/PublicShell";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/layout";
import { ErrorState, SkeletonCards } from "@/components/ui/states";
import { useT } from "@/context/I18nContext";
import { DEFAULT_MAP_CENTER, getDeviceLocation } from "@/lib/geocoding";
import { cn } from "@/lib/utils";

const RADII = [5, 10, 25, 50];

/** Trouver un point relais près d'un lieu : le Core cherche (du plus proche au plus éloigné), la carte et la liste suivent. */
export default function RelayPointsPage() {
  const t = useT();
  const [view, setView] = useState<"map" | "list">("map");
  const [points, setPoints] = useState<RelayPointSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [locating, setLocating] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [center, setCenter] = useState(DEFAULT_MAP_CENTER);
  const [radiusKm, setRadiusKm] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPoints(await searchRelayPoints({ latitude: center.latitude, longitude: center.longitude, radiusKm, onlyAvailable: true }));
    } catch (e) {
      setPoints([]);
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [center, radiusKm]);

  useEffect(() => { void load(); }, [load]);

  async function useMyLocation() {
    setLocating(true);
    setLocateFailed(false);
    try {
      const loc = await getDeviceLocation();
      setCenter({ latitude: loc.latitude, longitude: loc.longitude });
      setSelectedId(null);
    } catch {
      setLocateFailed(true);
    } finally {
      setLocating(false);
    }
  }

  return (
    <PublicShell>
      <PageHeader
        eyebrow={t("search.eyebrow")}
        title={t("search.title")}
        description={t("search.subtitle")}
        actions={<Link href="/relay-points/postuler" className={cn(buttonVariants())}><Plus />{t("landing.nav.apply")}</Link>}
      />

      <div className="mb-5 grid gap-3 rounded-xl border border-line bg-panel p-4 lg:grid-cols-[minmax(240px,1fr)_auto_auto] lg:items-end">
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-ink">{t("search.place")}</p>
          <PlaceSearch near={{ lat: center.latitude, lon: center.longitude }} onPick={(p) => { setCenter({ latitude: p.lat, longitude: p.lon }); setSelectedId(null); }} />
        </div>
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-ink">{t("search.radius")}</p>
          <div role="group" aria-label={t("search.radius")} className="flex gap-1.5">
            {RADII.map((r) => (
              <button key={r} type="button" aria-pressed={radiusKm === r} onClick={() => setRadiusKm(r)} className={cn("h-9 rounded-lg border px-3 text-[13px] font-medium tnum transition-colors", radiusKm === r ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute hover:border-faint/50")}>{r} km</button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={useMyLocation} loading={locating}><Navigation />{locating ? t("search.locating") : t("search.my_position")}</Button>
          <div role="group" aria-label={t("search.view")} className="flex rounded-lg border border-line p-0.5">
            {([["map", MapIcon], ["list", List]] as const).map(([v, Icon]) => (
              <button key={v} type="button" aria-pressed={view === v} aria-label={t(`search.view.${v}`)} onClick={() => setView(v)} className={cn("grid size-8 place-items-center rounded-md transition-colors", view === v ? "bg-accent-strong text-accent-ink" : "text-mute hover:text-ink")}><Icon size={16} aria-hidden /></button>
            ))}
          </div>
        </div>
        {locateFailed && <p role="alert" className="text-[12.5px] text-bad lg:col-span-3">{t("search.locate_failed")}</p>}
      </div>

      {loading ? (
        <SkeletonCards count={3} />
      ) : error ? (
        <ErrorState error={error} onRetry={load} />
      ) : view === "map" ? (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <RelayPointMap
            points={points}
            center={center}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onCenterChange={(c) => { setCenter(c); setSelectedId(null); }}
            radiusKm={radiusKm}
            className="h-[460px] w-full overflow-hidden rounded-xl border border-line xl:h-[calc(100vh-18rem)] xl:min-h-[460px]"
          />
          <div className="max-h-[460px] overflow-y-auto pr-1 xl:max-h-[calc(100vh-18rem)]">
            <RelayPointList points={points} selectedId={selectedId} />
          </div>
        </div>
      ) : (
        <RelayPointList points={points} wide />
      )}
      {!loading && !error && points.length > 0 && <p className="mt-4 text-[12.5px] text-faint tnum">{t("search.count", { n: points.length, km: radiusKm })}</p>}
    </PublicShell>
  );
}
