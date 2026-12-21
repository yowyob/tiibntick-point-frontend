"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import type { RelayPoint, ParcelHubStatus } from "@/types/relayPoint";
import { Status, type Tone } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { EASE } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

/**
 * Un statut qui CHANGE se voit : l'ancien libellé sort, le nouveau entre (changement de colis déposé → retiré,
 * de candidature en validation → approuvée…). Sans changement, aucune animation (`initial={false}`).
 */
function Morph({ id, children }: { id: string; children: ReactNode }) {
  return (
    <span className="relative inline-flex">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={id}
          initial={{ opacity: 0, y: 8, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.94 }}
          transition={{ duration: 0.28, ease: EASE }}
          className="inline-flex"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

const RELAY_TONE: Record<string, Tone> = { APPROVED: "ok", PENDING: "warn", SUSPENDED: "warn", REJECTED: "bad", REVOKED: "bad" };
const PARCEL_TONE: Record<ParcelHubStatus, Tone> = { IN_TRANSIT: "info", AT_HUB: "warn", PICKED_UP_FROM_HUB: "ok", RETURNED_TO_SENDER: "neutral" };

export function RelayStatusBadge({ status }: { status: RelayPoint["status"] }) {
  const t = useT();
  return (
    <Morph id={status}>
      <Status value={status} tone={RELAY_TONE[status] ?? "neutral"} label={t(`relay.status.${status}`)} />
    </Morph>
  );
}

export function ParcelStatusBadge({ status }: { status: ParcelHubStatus }) {
  const t = useT();
  return (
    <Morph id={status}>
      <Status value={status} tone={PARCEL_TONE[status]} label={t(`parcel.status.${status}`)} />
    </Morph>
  );
}

/** Remplissage du point : une jauge qui s'anime quand une place se libère ou se prend. */
export function Occupancy({ currentLoad, capacity, className }: { currentLoad: number; capacity: number; className?: string }) {
  const t = useT();
  const ratio = capacity > 0 ? Math.min(currentLoad / capacity, 1) : 0;
  const full = capacity > 0 && currentLoad >= capacity;
  const tone = full ? "bg-bad" : ratio >= 0.8 ? "bg-warn" : "bg-ok";
  return (
    <div className={cn("space-y-1.5", className)}>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={currentLoad}
        aria-label={t("relay.occupancy.label")}
        className="h-1.5 overflow-hidden rounded-full bg-hair"
      >
        <motion.div
          className={cn("h-full rounded-full", tone)}
          initial={false}
          animate={{ width: `${Math.round(ratio * 100)}%` }}
          transition={{ type: "spring", stiffness: 140, damping: 22 }}
        />
      </div>
      <p className="tnum text-[12px] text-mute">
        {capacity > 0 ? t("relay.occupancy.count", { used: currentLoad, total: capacity }) : t("relay.occupancy.unknown")}
      </p>
    </div>
  );
}

export function CapacityBadge({ currentLoad, capacity }: { currentLoad: number; capacity: number }) {
  const t = useT();
  const full = capacity > 0 && currentLoad >= capacity;
  return (
    <Morph id={full ? "full" : "open"}>
      <Status value={full ? "FULL" : "OPEN"} tone={full ? "bad" : "ok"} label={full ? t("relay.capacity.full") : t("relay.capacity.available")} />
    </Morph>
  );
}
