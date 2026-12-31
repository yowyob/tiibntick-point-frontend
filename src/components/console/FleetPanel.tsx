"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Plus, Search, Truck, UserMinus, UserPlus, Wrench, Archive, CheckCircle2, Camera } from "lucide-react";
import { useMemo, useState } from "react";
import { AssignDriverDialog, driverName } from "@/components/console/fleet/AssignDriverDialog";
import { RegisterVehicleDialog } from "@/components/console/fleet/RegisterVehicleDialog";
import { VehicleActionDialog, type VehicleAction } from "@/components/console/fleet/VehicleActionDialog";
import { VehiclePhotosDialog } from "@/components/console/fleet/VehiclePhotosDialog";
import { NotCurrent, needsCurrent } from "@/components/console/NotCurrent";
import { EASE } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Panel } from "@/components/ui/layout";
import { AsyncBlock, NoResults, SkeletonLines } from "@/components/ui/states";
import { Status, Tag, type Tone } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { pictureSrc } from "@/lib/pictures";
import { cn } from "@/lib/utils";
import { fleetDrivers, listVehicles } from "@/services/fleetService";
import type { RelayPoint } from "@/types/relayPoint";
import { VEHICLE_STATUSES, type Vehicle, type VehicleStatus } from "@/types/fleet";

const TONE: Record<VehicleStatus, Tone> = { AVAILABLE: "ok", ASSIGNED: "info", IN_MAINTENANCE: "warn", RETIRED: "neutral" };

/**
 * La flotte du point relais : ses véhicules, leurs conducteurs (des livreurs indépendants agréés), la maintenance.
 * Chaque action est celle d'un propriétaire sur SON antenne ; le Core refuse tout véhicule d'un autre point.
 */
export function FleetPanel({ point, enabled, epoch, onSwitched }: { point: RelayPoint; enabled: boolean; epoch: number; onSwitched: () => void }) {
  const t = useT();
  const pointId = point.id;
  const vehicles = useQuery(() => listVehicles(pointId), [pointId, epoch, enabled], { key: `fleet-vehicles:${pointId}` });
  const drivers = useQuery(() => fleetDrivers(pointId), [pointId, epoch, enabled, vehicles.data?.length], { key: `fleet-drivers:${pointId}` });
  const [filter, setFilter] = useState<VehicleStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [registering, setRegistering] = useState(false);
  const [assigning, setAssigning] = useState<Vehicle | null>(null);
  const [acting, setActing] = useState<{ action: VehicleAction; vehicle: Vehicle } | null>(null);
  const [picturing, setPicturing] = useState<Vehicle | null>(null);

  const names = useMemo(() => new Map((drivers.data ?? []).map((d) => [d.id, driverName(d)])), [drivers.data]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: vehicles.data?.length ?? 0 };
    for (const v of vehicles.data ?? []) c[v.status] = (c[v.status] ?? 0) + 1;
    return c;
  }, [vehicles.data]);
  const reload = () => { vehicles.reload(); drivers.reload(); };

  return (
    <>
      <Panel
        title={t("fleet.title")}
        description={t("fleet.text")}
        flush
        actions={enabled ? <Button onClick={() => setRegistering(true)}><Plus />{t("fleet.add")}</Button> : undefined}
      >
        {!enabled ? (
          <EmptyState icon={<Truck size={20} aria-hidden />} title={t("fleet.not_yet")}>{t("fleet.not_yet_text")}</EmptyState>
        ) : vehicles.error && needsCurrent(vehicles.error) ? (
          <NotCurrent point={point} onSwitched={onSwitched} />
        ) : (
          <AsyncBlock query={vehicles} skeleton={<div className="p-5"><SkeletonLines lines={4} /></div>}>
            {(list) => {
              if (list.length === 0) {
                return (
                  <EmptyState icon={<Truck size={20} aria-hidden />} title={t("fleet.empty.title")} action={<Button onClick={() => setRegistering(true)}><Plus />{t("fleet.add")}</Button>}>
                    {t("fleet.empty.text")}
                  </EmptyState>
                );
              }
              const needle = search.trim().toLowerCase();
              const shown = list
                .filter((v) => filter === "ALL" || v.status === filter)
                .filter((v) => !needle || `${v.registrationNumber} ${v.brand} ${v.model}`.toLowerCase().includes(needle))
                .sort((a, b) => Number(a.status === "RETIRED") - Number(b.status === "RETIRED") || a.registrationNumber.localeCompare(b.registrationNumber));
              return (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hair px-5 py-3">
                    <div role="group" aria-label={t("fleet.filter")} className="flex flex-wrap gap-1.5">
                      {(["ALL", ...VEHICLE_STATUSES] as const).map((s) => (
                        <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={cn("rounded-full border px-3 py-1 text-[12.5px] transition-colors", filter === s ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute hover:border-faint/50")}>
                          {t(`fleet.status.${s}`)} <span className="tnum text-faint">{counts[s] ?? 0}</span>
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-60">
                      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
                      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("fleet.search")} aria-label={t("fleet.search")} className="pl-9" />
                    </div>
                  </div>
                  {shown.length === 0 ? (
                    <NoResults query={search || t(`fleet.status.${filter}`)} onClear={() => { setSearch(""); setFilter("ALL"); }} />
                  ) : (
                    <ul className="grid gap-px bg-hair">
                      <AnimatePresence initial={false}>
                        {shown.map((v) => (
                          <motion.li key={v.id} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="bg-panel">
                            <VehicleRow vehicle={v} driver={v.assignedDelivererId ? names.get(v.assignedDelivererId) ?? "" : ""} onAssign={() => setAssigning(v)} onAct={(action) => setActing({ action, vehicle: v })} onPhotos={() => setPicturing(v)} />
                          </motion.li>
                        ))}
                      </AnimatePresence>
                    </ul>
                  )}
                </div>
              );
            }}
          </AsyncBlock>
        )}
      </Panel>
      <RegisterVehicleDialog open={registering} pointId={pointId} onClose={() => setRegistering(false)} onDone={reload} />
      <AssignDriverDialog vehicle={assigning} pointId={pointId} onClose={() => setAssigning(null)} onDone={reload} />
      <VehiclePhotosDialog vehicle={picturing} pointId={pointId} onClose={() => setPicturing(null)} onDone={reload} />
      <VehicleActionDialog action={acting?.action ?? null} vehicle={acting?.vehicle ?? null} pointId={pointId} onClose={() => setActing(null)} onDone={reload} />
    </>
  );
}

function VehicleRow({ vehicle: v, driver, onAssign, onAct, onPhotos }: { vehicle: Vehicle; driver: string; onAssign: () => void; onAct: (a: VehicleAction) => void; onPhotos: () => void }) {
  const t = useT();
  const cover = pictureSrc(v.photoUrls?.[0]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt={t("fleet.photos.alt", { plate: v.registrationNumber })} loading="lazy" className="size-14 shrink-0 rounded-lg border border-line object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[15px] font-medium tracking-wide text-ink">{v.registrationNumber}</span>
          <Tag className="normal-case tracking-normal">{t(`fleet.type.${v.type}`) === `fleet.type.${v.type}` ? v.type : t(`fleet.type.${v.type}`)}</Tag>
          <Status value={v.status} tone={TONE[v.status]} label={t(`fleet.status.${v.status}`)} />
        </div>
        <p className="mt-1 text-[13px] text-mute">
          {v.brand} {v.model} · {v.yearOfManufacture}
          {v.capacity && <> · {t("fleet.capacity", { kg: v.capacity.maxWeightKg, m3: v.capacity.maxVolumeM3 })}</>}
          {v.hasRefrigeration && <> · {t("fleet.cold")}</>}
        </p>
        {v.status === "ASSIGNED" && <p className="mt-1 text-[13px] text-ink">{t("fleet.driver")} : <span className="font-medium">{driver || t("fleet.driver.unnamed")}</span></p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {v.status !== "RETIRED" && <Button size="sm" variant="outline" onClick={onPhotos}><Camera />{t("fleet.photos.cta", { count: v.photoUrls?.length ?? 0 })}</Button>}
        {v.status === "AVAILABLE" && <Button size="sm" onClick={onAssign}><UserPlus />{t("fleet.action.assign")}</Button>}
        {v.status === "ASSIGNED" && <Button size="sm" variant="outline" onClick={() => onAct("release")}><UserMinus />{t("fleet.action.release.cta")}</Button>}
        {v.status === "AVAILABLE" && <Button size="sm" variant="outline" onClick={() => onAct("maintenance")}><Wrench />{t("fleet.action.maintenance.cta")}</Button>}
        {v.status === "IN_MAINTENANCE" && <Button size="sm" onClick={() => onAct("end-maintenance")}><CheckCircle2 />{t("fleet.action.end-maintenance.cta")}</Button>}
        {(v.status === "AVAILABLE" || v.status === "IN_MAINTENANCE") && <Button size="sm" variant="ghost" onClick={() => onAct("retire")}><Archive />{t("fleet.action.retire.menu")}</Button>}
      </div>
    </div>
  );
}
