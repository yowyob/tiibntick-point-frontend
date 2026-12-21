"use client";

import { motion } from "framer-motion";
import { Inbox, Truck } from "lucide-react";
import { EASE } from "@/components/motion/primitives";
import { EmptyState } from "@/components/ui/layout";
import { Status } from "@/components/ui/status";
import { useT, useI18n } from "@/context/I18nContext";
import type { ExpectedParcel } from "@/services/managerService";

/** Les colis que le point doit recevoir et n'a pas encore reçus : le destinataire, le titre, depuis quand. */
export function ExpectedParcels({ items }: { items: ExpectedParcel[] }) {
  const t = useT();
  const { language } = useI18n();
  if (items.length === 0) {
    return <EmptyState icon={<Inbox size={20} aria-hidden />} title={t("manager.expected.empty.title")}>{t("manager.expected.empty.text")}</EmptyState>;
  }
  return (
    <ul className="divide-y divide-hair">
      {items.map((p, i) => (
        <motion.li key={p.deliveryNeedId} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.04, ease: EASE }} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
          <span className="grid size-9 place-items-center rounded-lg border border-line bg-sunken text-info"><Truck size={16} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium text-ink">{p.title || t("manager.expected.untitled")}</p>
            <p className="text-[12.5px] text-mute">{[p.recipientFirstName, p.recipientLastName].filter(Boolean).join(" ") || t("manager.expected.no_recipient")}</p>
          </div>
          {p.status && <Status value={p.status} label={p.status} />}
          {p.createdAt && <time className="tnum text-[12.5px] text-faint" dateTime={p.createdAt}>{new Date(p.createdAt).toLocaleDateString(language, { day: "numeric", month: "short" })}</time>}
        </motion.li>
      ))}
    </ul>
  );
}
