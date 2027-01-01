"use client";

import { ArrowRight, MapPin } from "lucide-react";
import { Spotlight } from "@/components/motion/primitives";
import { Occupancy, RelayStatusBadge } from "@/components/relay/RelayStatusBadge";
import { Tag } from "@/components/ui/status";
import { PlaceRoleTag } from "@/components/console/PlaceRoleTag";
import { useT } from "@/context/I18nContext";
import type { Place } from "@/types/team";
import type { RelayPoint } from "@/types/relayPoint";

/** Un point du propriétaire : état, remplissage, adresse. Un clic ouvre son tableau de bord. */
export function PointCard({ point, current, place, onOpen }: { point: RelayPoint; current: boolean; place?: Place | null; onOpen: () => void }) {
  const t = useT();
  return (
    <Spotlight lift={3}>
      <button type="button" onClick={onOpen} className="block w-full p-5 text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[16px] font-semibold text-ink">{point.name}</h3>
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Tag>{t(`apply.type.${point.type}`)}</Tag>
              {current && <Tag tone="info">{t("manager.point.current")}</Tag>}
              <PlaceRoleTag place={place} className="" />
              {point.isActive === false && <Tag tone="warn">{t("manager.point.paused")}</Tag>}
            </p>
          </div>
          <RelayStatusBadge status={point.status} />
        </div>
        <p className="mt-3 flex items-start gap-2 text-[13.5px] text-mute"><MapPin size={15} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden />{[point.address, point.city].filter(Boolean).join(", ") || t("relay.no_address")}</p>
        <Occupancy currentLoad={point.currentLoad} capacity={point.capacity} className="mt-4" />
        <p className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-accent-strong">{t("manager.point.open")}<ArrowRight size={14} aria-hidden /></p>
      </button>
    </Spotlight>
  );
}
