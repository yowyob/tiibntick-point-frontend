"use client";

import { TrackLink } from "@/components/ui/track-link";
import { PackagePlus, PackageSearch, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { NewShipmentDialog } from "@/components/console/shipments/NewShipmentDialog";
import { ResponsesDialog } from "@/components/console/shipments/ResponsesDialog";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/layout";
import { AsyncBlock, SkeletonLines } from "@/components/ui/states";
import { Status } from "@/components/ui/status";
import { useI18n, useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { fleetDrivers } from "@/services/fleetService";
import { listShipments, withdrawShipment } from "@/services/shipmentService";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { Notice } from "@/components/ui/layout";
import type { RelayPoint } from "@/types/relayPoint";
import type { Shipment } from "@/types/shipments";

/**
 * Les envois du propriétaire, dont ceux pris au comptoir : le point publie le colis, les livreurs répondent (sur devis) ou
 * le Core fixe le prix (Go), et le point choisit son livreur en sécurisant le paiement.
 */
export function ShipmentsPanel({ point, enabled, epoch, onChanged, canCreate = true, canSelect = true }: { point: RelayPoint; enabled: boolean; epoch: number; onChanged: () => void; canCreate?: boolean; canSelect?: boolean }) {
  const t = useT();
  const { language } = useI18n();
  const shipments = useQuery(() => listShipments(point.id), [point.id, epoch, enabled], { key: `shipments:${point.id}` });
  const drivers = useQuery(() => fleetDrivers(point.id).catch(() => []), [point.id, epoch, enabled], { key: `shipments-drivers:${point.id}` });
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Shipment | null>(null);
  const { toast } = useToast();
  // Retirer un envoi publié : confirmation sur place, erreur du Core lisible, rien n'est rejoué tout seul.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  async function withdraw(s: Shipment) {
    setWithdrawing(s.id); setWithdrawError(null);
    try {
      await withdrawShipment(point.id, s.id);
      toast({ title: t("shipment.withdraw.done") });
      setConfirming(null);
      shipments.reload(); onChanged();
    } catch (e) { setWithdrawError(errorText(e, t("shipment.withdraw.failed"))); } finally { setWithdrawing(null); }
  }
  const ownDrivers = useMemo(() => new Set((drivers.data ?? []).map((d) => d.id)), [drivers.data]);
  const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric" }) : "—");

  return (
    <>
      <Panel title={t("shipment.title")} description={t(canSelect ? "shipment.text" : "shipment.text_team")} flush actions={enabled && canCreate ? <Button onClick={() => setCreating(true)}><PackagePlus />{t("shipment.new")}</Button> : undefined}>
        {!enabled ? (
          <EmptyState icon={<Send size={20} aria-hidden />} title={t("shipment.not_yet")}>{t("shipment.not_yet_text")}</EmptyState>
        ) : (
          <AsyncBlock query={shipments} skeleton={<div className="p-5"><SkeletonLines lines={4} /></div>}>
            {(list) => list.length === 0 ? (
              <EmptyState icon={<PackageSearch size={20} aria-hidden />} title={t("shipment.empty.title")} action={canCreate ? <Button onClick={() => setCreating(true)}><PackagePlus />{t("shipment.new")}</Button> : undefined}>{t("shipment.empty.text")}</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                {withdrawError && <div className="p-4"><Notice tone="bad" title={t("shipment.withdraw.failed")}>{withdrawError}</Notice></div>}
                <table className="w-full min-w-[640px] text-left text-[13.5px]">
                  <thead><tr className="border-b border-hair text-[11.5px] uppercase tracking-[0.1em] text-faint">
                    <th className="px-5 py-3 font-medium">{t("shipment.col.parcel")}</th><th className="px-3 py-3 font-medium">{t("shipment.col.recipient")}</th>
                    <th className="px-3 py-3 font-medium">{t("shipment.col.status")}</th><th className="px-3 py-3 font-medium">{t("shipment.col.date")}</th>
                    <th className="px-5 py-3 text-right font-medium"><span className="sr-only">{t("manager.stock.col.action")}</span></th>
                  </tr></thead>
                  <tbody>
                    {[...list].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).map((s) => (
                      <tr key={s.id} className="border-b border-hair last:border-0">
                        <td className="px-5 py-3"><span className="block font-medium text-ink">{s.title}</span>{s.trackingCode && <span className="mt-1 flex flex-wrap items-center gap-2"><span className="font-mono text-[12px] text-mute">{s.trackingCode}</span>{s.status !== "CANCELLED" && s.status !== "EXPIRED" && <TrackLink code={s.trackingCode} />}</span>}</td>
                        <td className="px-3 py-3 text-mute">{[s.recipientFirstName, s.recipientLastName].filter(Boolean).join(" ") || "—"}</td>
                        <td className="px-3 py-3"><Status value={s.status} label={t(`shipment.status.${s.status}`) === `shipment.status.${s.status}` ? s.status : t(`shipment.status.${s.status}`)} /></td>
                        <td className="tnum px-3 py-3 text-mute">{fmt(s.createdAt)}</td>
                        <td className="px-5 py-3 text-right">
                          {confirming === s.id ? (
                            <span className="flex flex-wrap items-center justify-end gap-1.5" role="group" aria-label={t("shipment.withdraw.confirm")}>
                              <span className="text-[12.5px] text-mute">{t("shipment.withdraw.confirm")}</span>
                              <Button size="sm" variant="outline" loading={withdrawing === s.id} onClick={() => withdraw(s)}>{t("shipment.withdraw.yes")}</Button>
                              <Button size="sm" variant="ghost" disabled={withdrawing === s.id} onClick={() => { setConfirming(null); setWithdrawError(null); }}>{t("shipment.withdraw.keep")}</Button>
                            </span>
                          ) : (
                            <span className="flex flex-wrap items-center justify-end gap-1.5">
                              {canSelect && s.pricingMode === "QUOTE_REQUEST" && (s.status === "PUBLISHED" || s.status === "IN_NEGOTIATION") && <Button size="sm" variant="outline" onClick={() => setViewing(s)}>{t("shipment.action.responses")}</Button>}
                              {canCreate && s.status === "PUBLISHED" && !s.assignedFreelancerId && <Button size="sm" variant="ghost" onClick={() => { setConfirming(s.id); setWithdrawError(null); }}>{t("shipment.withdraw.action")}</Button>}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AsyncBlock>
        )}
      </Panel>
      <NewShipmentDialog open={creating} point={point} onClose={() => setCreating(false)} onDone={() => { shipments.reload(); onChanged(); }} />
      <ResponsesDialog shipment={viewing} pointId={point.id} ownDrivers={ownDrivers} onClose={() => setViewing(null)} onChanged={() => shipments.reload()} />
    </>
  );
}
