"use client";

import { Star, Truck } from "lucide-react";
import { useState } from "react";
import { SelectionDialog } from "@/components/console/shipments/SelectionDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/layout";
import { AsyncBlock, SkeletonLines } from "@/components/ui/states";
import { Tag } from "@/components/ui/status";
import { useI18n, useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { listResponses } from "@/services/shipmentService";
import type { Shipment } from "@/types/shipments";

/** Candidatures à un envoi sur devis. Les livreurs de la flotte du point sont signalés : le point reste libre de les choisir ou non. */
export function ResponsesDialog({ shipment, pointId, ownDrivers, onClose, onChanged }: { shipment: Shipment | null; pointId: string; ownDrivers: Set<string>; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const { language } = useI18n();
  const query = useQuery(() => (shipment ? listResponses(pointId, shipment.id) : Promise.resolve([])), [shipment?.id, pointId]);
  const [choosing, setChoosing] = useState<string | null>(null);
  const money = (n: number | null) => (n == null ? "—" : new Intl.NumberFormat(language).format(Math.round(n)));
  const open = shipment && ["PUBLISHED", "IN_NEGOTIATION"].includes(shipment.status);

  return (
    <>
      <Dialog open={shipment !== null && choosing === null} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-[24px] font-normal">{t("shipment.responses.title")}</DialogTitle>
            <DialogDescription>{shipment?.title}</DialogDescription>
          </DialogHeader>
          <AsyncBlock query={query} skeleton={<SkeletonLines lines={3} />}>
            {(list) => list.length === 0 ? (
              <EmptyState icon={<Truck size={20} aria-hidden />} title={t("shipment.responses.empty")}>{t("shipment.responses.empty_text")}</EmptyState>
            ) : (
              <ul className="grid gap-2">
                {list.map((r) => (
                  <li key={r.subscriptionId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink">
                        {`${r.firstName} ${r.lastName}`.trim() || t("fleet.driver.unnamed")}
                        {ownDrivers.has(r.freelancerId) && <Tag tone="info" className="normal-case tracking-normal">{t("shipment.responses.own_fleet")}</Tag>}
                      </p>
                      <p className="mt-0.5 flex items-center gap-3 text-[12.5px] text-mute">
                        {r.rating != null && <span className="inline-flex items-center gap-1"><Star size={12} className="text-accent-strong" aria-hidden />{r.rating.toFixed(1)}</span>}
                        {r.totalDeliveries != null && <span>{t("fleet.assign.deliveries", { n: r.totalDeliveries })}</span>}
                        {r.vehicleType && <span>{r.vehicleType}</span>}
                      </p>
                      {r.message && <p className="mt-1 text-[13px] text-mute">« {r.message} »</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tnum text-[15px] font-medium text-ink">{money(r.proposedAmount)} {r.currency}</span>
                      {open && <Button size="sm" onClick={() => setChoosing(r.subscriptionId)}>{t("shipment.responses.choose")}</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AsyncBlock>
        </DialogContent>
      </Dialog>
      <SelectionDialog target={(query.data ?? []).find((r) => r.subscriptionId === choosing) ?? null} pointId={pointId} announcementId={shipment?.id ?? ""} onClose={() => setChoosing(null)} onDone={() => { setChoosing(null); onChanged(); onClose(); }} />
    </>
  );
}
