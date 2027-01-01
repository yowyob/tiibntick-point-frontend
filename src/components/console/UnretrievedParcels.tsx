"use client";

import { BellRing, KeyRound, MessageSquare, PackageCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { DeskTab } from "@/components/parcel/ParcelDeskDialog";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/layout";
import { NoResults } from "@/components/ui/states";
import { Status } from "@/components/ui/status";
import { TrackLink } from "@/components/ui/track-link";
import { useI18n, useT } from "@/context/I18nContext";
import { cn } from "@/lib/utils";
import { isOverdue, unretrievedRows } from "@/lib/unretrieved";
import type { RelayParcelEntry, RelayPointPricingPolicy } from "@/types/relayPoint";

/**
 * Les colis restés au point sans être retirés, du plus ancien au plus récent. Au-delà du délai de garde, le Core
 * déclare la livraison non retirée et crée le retour vers l'expéditeur : le point ne paie jamais ce retour, et peut
 * encore remettre le colis tant qu'il est là.
 */
export function UnretrievedParcels({ parcels, pricing, onPickup, onDesk }: { parcels: RelayParcelEntry[]; pricing: RelayPointPricingPolicy | null; onPickup: (p: RelayParcelEntry) => void; onDesk?: (p: RelayParcelEntry, tab: DeskTab) => void }) {
  const t = useT();
  const { language } = useI18n();
  const [only, setOnly] = useState(false);
  const rows = unretrievedRows(parcels, pricing);
  const late = rows.filter(isOverdue);
  const shown = only ? late : rows;
  const money = (n?: number, c?: string) => (n == null ? "—" : `${new Intl.NumberFormat(language).format(Math.round(n))} ${c ?? pricing?.currency ?? ""}`.trim());

  return (
    <div>
      <div className="grid gap-3 border-b border-hair p-5">
        {!pricing && <Notice tone="info" title={t("unretrieved.no_policy")}>{t("unretrieved.no_policy_text")}</Notice>}
        {pricing && <p className="text-[13px] text-mute">{t("unretrieved.policy", { days: pricing.gracePeriodDays, penalty: money(pricing.penaltyPerDay, pricing.currency) })}</p>}
        <Notice tone="info" title={t("unretrieved.what_happens")}>{t("unretrieved.what_happens_text")}</Notice>
        <div className="flex items-start gap-3 rounded-xl border border-line bg-sunken px-4 py-3.5" data-testid="hold-reminders">
          <BellRing size={16} className="mt-0.5 shrink-0 text-info" aria-hidden />
          <div className="min-w-0 text-[13.5px] leading-relaxed">
            <p className="font-medium text-ink">{t("unretrieved.reminders_title")}</p>
            <p className="mt-0.5 text-mute">{t("unretrieved.reminders_text")}</p>
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<PackageCheck size={20} aria-hidden />} title={t("unretrieved.empty.title")}>{t("unretrieved.empty.text")}</EmptyState>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-hair px-5 py-3">
            <p className="flex items-center gap-2 text-[13px] text-mute"><TriangleAlert size={15} className={late.length ? "text-warn" : "text-faint"} aria-hidden />{t("unretrieved.summary", { late: late.length, total: rows.length })}</p>
            <button type="button" aria-pressed={only} onClick={() => setOnly((v) => !v)} className={cn("rounded-full border px-3 py-1 text-[12.5px] transition-colors", only ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute hover:border-faint/50")}>{t("unretrieved.only_late")}</button>
          </div>
          {shown.length === 0 ? (
            <NoResults query={t("unretrieved.only_late")} onClear={() => setOnly(false)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[13.5px]">
                <thead><tr className="border-b border-hair text-[11.5px] uppercase tracking-[0.1em] text-faint">
                  <th className="px-5 py-3 font-medium">{t("manager.stock.col.parcel")}</th><th className="px-3 py-3 font-medium">{t("unretrieved.col.days")}</th>
                  <th className="px-3 py-3 font-medium">{t("manager.stock.col.status")}</th><th className="px-3 py-3 font-medium">{t("unretrieved.col.fees")}</th>
                  <th className="px-5 py-3 text-right font-medium"><span className="sr-only">{t("manager.stock.col.action")}</span></th>
                </tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.parcel.trackingNumber} className="border-b border-hair last:border-0">
                      <td className="px-5 py-3 font-mono text-[12.5px] text-ink">{r.parcel.trackingNumber.slice(0, 8)}…</td>
                      <td className="tnum px-3 py-3 text-ink">{t("unretrieved.days", { n: r.days })}</td>
                      <td className="px-3 py-3">
                        {r.overdueDays == null ? <Status value="PENDING" tone="neutral" label={t("unretrieved.state.unknown")} />
                          : r.overdueDays > 0 ? <Status value="EXPIRED" tone="bad" label={t("unretrieved.state.late", { n: r.overdueDays })} />
                          : <Status value="ACTIVE" tone="ok" label={t("unretrieved.state.ok")} />}
                      </td>
                      <td className="tnum px-3 py-3 text-mute">{r.parcel.penaltyFee ? money(r.parcel.penaltyFee, r.parcel.currency) : r.parcel.storageFee ? money(r.parcel.storageFee, r.parcel.currency) : "—"}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {r.parcel.trackingCode && <TrackLink code={r.parcel.trackingCode} />}
                          {onDesk && <Button size="sm" variant="ghost" onClick={() => onDesk(r.parcel, "messages")}><MessageSquare />{t("parcel.desk.messages")}</Button>}
                          <Button size="sm" variant="outline" onClick={() => onPickup(r.parcel)}><KeyRound />{t("manager.action.pickup")}</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
