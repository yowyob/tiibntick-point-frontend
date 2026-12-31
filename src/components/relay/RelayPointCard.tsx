"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowUpRight, MapPin, Navigation } from "lucide-react";
import type { RelayPointSearchResult } from "@/types/relayPoint";
import { Spotlight } from "@/components/motion/primitives";
import { Tag } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { cn } from "@/lib/utils";
import { CapacityBadge, Occupancy } from "./RelayStatusBadge";

interface RelayPointCardProps {
  point: RelayPointSearchResult;
  selected?: boolean;
  onSelect?: (id: string) => void;
}

/** Un point relais en liste : nom, adresse, distance, place libre. Une carte, un lien vers sa fiche. */
export default function RelayPointCard({ point, selected, onSelect }: RelayPointCardProps) {
  const t = useT();
  const cover = point.photos?.[0];
  const body = (
    <div>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt={t("relay.photo_alt", { name: point.name })} loading="lazy" className="h-36 w-full rounded-t-xl object-cover" />
      )}
    <div className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15.5px] font-semibold text-ink">{point.name}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-mute">
            <Tag>{t(`apply.type.${point.type}`)}</Tag>
            {point.distanceKm != null && (
              <span className="inline-flex items-center gap-1 tnum"><Navigation size={12} aria-hidden />{t("relay.distance", { km: point.distanceKm.toFixed(1) })}</span>
            )}
          </p>
        </div>
        <CapacityBadge currentLoad={point.currentLoad} capacity={point.capacity} />
      </div>
      <p className="mt-3 flex items-start gap-2 text-[13.5px] text-mute">
        <MapPin size={15} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden />
        <span>{[point.address, point.city].filter(Boolean).join(", ") || t("relay.no_address")}</span>
      </p>
      {point.capacity > 0 && <Occupancy currentLoad={point.currentLoad} capacity={point.capacity} className="mt-3" />}
      {!onSelect && (
        <p className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-strong">{t("relay.open_sheet")}<ArrowUpRight size={13} aria-hidden /></p>
      )}
    </div>
    </div>
  );

  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.35 }}>
      <Spotlight lift={3} className={cn(selected && "border-accent ring-2 ring-accent/25")}>
        {onSelect ? (
          <button type="button" onClick={() => onSelect(point.id)} aria-pressed={selected} className="block w-full text-left">{body}</button>
        ) : (
          <Link href={`/relay-points/${point.id}`} className="block">{body}</Link>
        )}
      </Spotlight>
    </motion.div>
  );
}
