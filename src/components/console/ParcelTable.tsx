"use client";

import { AnimatePresence, motion } from "framer-motion";
import { KeyRound, MessageSquare, PackageOpen, ScanLine, ShieldCheck } from "lucide-react";
import type { RelayParcelEntry } from "@/types/relayPoint";
import { EASE } from "@/components/motion/primitives";
import { ParcelStatusBadge } from "@/components/relay/RelayStatusBadge";
import { Button } from "@/components/ui/button";
import type { DeskTab } from "@/components/parcel/ParcelDeskDialog";
import { StorageCell } from "@/components/console/StorageCell";
import { EmptyState, Notice } from "@/components/ui/layout";
import { TrackLink } from "@/components/ui/track-link";
import { storageByPacket, type StorageEntry } from "@/lib/storage";
import { errorText } from "@/lib/client/errors";
import { useT } from "@/context/I18nContext";
import { useI18n } from "@/context/I18nContext";

/**
 * Le stock : une ligne par colis. Quand un colis change d'état (déposé → remis), sa ligne le montre : l'étiquette
 * se remplace en douceur et la ligne se réordonne ; un colis qui arrive entre par le haut.
 */
export interface StorageView {
  /** Fin de garde et rappels du Core ; indéfini tant qu'ils ne sont pas lus. */
  entries: StorageEntry[] | undefined;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

export function ParcelTable({ parcels, onPickup, onDeposit, onDesk, storage }: { parcels: RelayParcelEntry[]; onPickup: (p: RelayParcelEntry) => void; onDeposit: () => void; onDesk?: (p: RelayParcelEntry, tab: DeskTab) => void; storage?: StorageView }) {
  const t = useT();
  const { language } = useI18n();
  if (parcels.length === 0) {
    return (
      <EmptyState icon={<PackageOpen size={20} aria-hidden />} title={t("manager.stock.empty.title")} action={<Button onClick={onDeposit}><ScanLine />{t("manager.action.deposit")}</Button>}>
        {t("manager.stock.empty.text")}
      </EmptyState>
    );
  }
  const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  const guard = storage ? storageByPacket(storage.entries ?? []) : null;
  const ordered = [...parcels].sort((a, b) => Number(b.status === "AT_HUB") - Number(a.status === "AT_HUB") || (b.depositedAt ?? "").localeCompare(a.depositedAt ?? ""));
  return (
    <div className="overflow-x-auto">
      {storage?.error != null && (
        <div className="p-4">
          <Notice tone="warn" title={t("manager.storage.failed")} action={<Button size="sm" variant="outline" onClick={storage.reload}>{t("ui.states.error.retry")}</Button>}>{errorText(storage.error)}</Notice>
        </div>
      )}
      <table className="w-full min-w-[720px] text-left text-[13.5px]">
        <thead>
          <tr className="border-b border-hair text-[11.5px] uppercase tracking-[0.1em] text-faint">
            <th className="px-5 py-3 font-medium">{t("manager.stock.col.parcel")}</th>
            <th className="px-3 py-3 font-medium">{t("manager.stock.col.status")}</th>
            <th className="px-3 py-3 font-medium">{t("manager.stock.col.deposited")}</th>
            {storage && <th className="px-3 py-3 font-medium">{t("manager.stock.col.storage")}</th>}
            <th className="px-5 py-3 text-right font-medium"><span className="sr-only">{t("manager.stock.col.action")}</span></th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {ordered.map((p) => (
              <motion.tr key={p.trackingNumber} layout initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="border-b border-hair last:border-0">
                <td className="px-5 py-3 font-mono text-[12.5px] text-ink">{p.trackingNumber.slice(0, 8)}…</td>
                <td className="px-3 py-3"><ParcelStatusBadge status={p.status} /></td>
                <td className="tnum px-3 py-3 text-mute">{fmt(p.depositedAt)}</td>
                {storage && (
                  <td className="px-3 py-3 align-top text-[13px]">
                    {p.status === "AT_HUB" ? <StorageCell entry={guard?.get(p.trackingNumber)} loading={storage.loading} failed={storage.error != null} /> : <span className="text-faint">—</span>}
                  </td>
                )}
                <td className="px-5 py-3 text-right">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {(p.trackingCode ?? guard?.get(p.trackingNumber)?.trackingCode) && <TrackLink code={(p.trackingCode ?? guard?.get(p.trackingNumber)?.trackingCode)!} />}
                    {onDesk && p.status === "AT_HUB" && <Button size="sm" variant="outline" onClick={() => onDesk(p, "codes")}><ShieldCheck />{t("parcel.desk.codes")}</Button>}
                    {onDesk && <Button size="sm" variant="ghost" onClick={() => onDesk(p, "messages")}><MessageSquare />{t("parcel.desk.messages")}</Button>}
                    {p.status === "AT_HUB" && <Button size="sm" variant="outline" onClick={() => onPickup(p)}><KeyRound />{t("manager.action.pickup")}</Button>}
                  </div>
                </td>
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}
