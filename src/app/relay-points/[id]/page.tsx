"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, use } from "react";
import { ArrowLeft, Boxes, MapPin, Phone, Ruler } from "lucide-react";
import { getRelayPointDetail, type RelayPointDetail } from "@/services/relayPointService";
import { CapacityBadge, Occupancy, RelayStatusBadge } from "@/components/relay/RelayStatusBadge";
import { PublicShell } from "@/components/shell/PublicShell";
import { DescriptionList, PageHeader, Panel } from "@/components/ui/layout";
import { ErrorState, SkeletonPage } from "@/components/ui/states";
import { Tag } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <div className="skeleton h-72 w-full rounded-xl" /> });

export default function RelayPointDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const t = useT();
  const [point, setPoint] = useState<RelayPointDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPoint(await getRelayPointDetail(params.id));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [params.id]);
  useEffect(() => { void load(); }, [load]);

  return (
    <PublicShell>
      <Link href="/relay-points" className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />{t("common.back")}</Link>
      {loading ? (
        <SkeletonPage />
      ) : error || !point ? (
        <ErrorState error={error ?? new Error("missing")} onRetry={load} />
      ) : (
        <>
          <PageHeader
            eyebrow={t(`apply.type.${point.type}`)}
            title={point.name}
            description={[point.address, point.lieuDit, point.city].filter(Boolean).join(", ")}
            actions={<><RelayStatusBadge status={point.status} /><CapacityBadge currentLoad={point.currentLoad} capacity={point.capacity} /></>}
          />
          {point.latitude && point.longitude ? (
            <div className="mb-6 overflow-hidden rounded-xl border border-line">
              <MapView center={{ latitude: point.latitude, longitude: point.longitude }} zoom={16} markers={[{ id: point.id, latitude: point.latitude, longitude: point.longitude, label: point.name }]} className="h-72 w-full" />
            </div>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title={t("detail.info")} index={0}>
              <DescriptionList items={[
                { label: <span className="inline-flex items-center gap-1.5"><MapPin size={13} aria-hidden />{t("apply.address")}</span>, value: [point.address, point.city].filter(Boolean).join(", ") || "—" },
                { label: t("apply.landmark"), value: point.lieuDit || "—" },
                { label: <span className="inline-flex items-center gap-1.5"><Phone size={13} aria-hidden />{t("apply.phone")}</span>, value: point.ownerPhone || "—" },
              ]} />
            </Panel>
            <Panel title={t("detail.storage")} index={1}>
              <Occupancy currentLoad={point.currentLoad} capacity={point.capacity} />
              {(point.storageLength || point.storageWidth || point.storageHeight) && (
                <p className="mt-4 flex items-center gap-2 text-[13.5px] text-mute"><Ruler size={14} aria-hidden /><Tag>{[point.storageLength, point.storageWidth, point.storageHeight].filter(Boolean).join(" × ")} {point.storageDimensionUnit ?? "cm"}</Tag></p>
              )}
              {point.freePlaces != null && <p className="mt-3 flex items-center gap-2 text-[13.5px] text-ink tnum"><Boxes size={14} aria-hidden />{t("relay.free_places", { n: point.freePlaces })}</p>}
            </Panel>
          </div>
        </>
      )}
    </PublicShell>
  );
}
