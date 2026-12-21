"use client";

import { AnimatePresence, motion } from "framer-motion";
import { KeyRound, PackageOpen, ScanLine } from "lucide-react";
import type { RelayParcelEntry } from "@/types/relayPoint";
import { EASE } from "@/components/motion/primitives";
import { ParcelStatusBadge } from "@/components/relay/RelayStatusBadge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useI18n } from "@/context/I18nContext";

/**
 * Le stock : une ligne par colis. Quand un colis change d'état (déposé → remis), sa ligne le montre : l'étiquette
 * se remplace en douceur et la ligne se réordonne ; un colis qui arrive entre par le haut.
 */
export function ParcelTable({ parcels, onPickup, onDeposit }: { parcels: RelayParcelEntry[]; onPickup: (p: RelayParcelEntry) => void; onDeposit: () => void }) {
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
  const ordered = [...parcels].sort((a, b) => Number(b.status === "AT_HUB") - Number(a.status === "AT_HUB") || (b.depositedAt ?? "").localeCompare(a.depositedAt ?? ""));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-[13.5px]">
        <thead>
          <tr className="border-b border-hair text-[11.5px] uppercase tracking-[0.1em] text-faint">
            <th className="px-5 py-3 font-medium">{t("manager.stock.col.parcel")}</th>
            <th className="px-3 py-3 font-medium">{t("manager.stock.col.status")}</th>
            <th className="px-3 py-3 font-medium">{t("manager.stock.col.deposited")}</th>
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
                <td className="px-5 py-3 text-right">
                  {p.status === "AT_HUB" && <Button size="sm" variant="outline" onClick={() => onPickup(p)}><KeyRound />{t("manager.action.pickup")}</Button>}
                </td>
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}
