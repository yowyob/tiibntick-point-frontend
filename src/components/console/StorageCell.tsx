"use client";

import { BellRing, Check } from "lucide-react";
import { Skeleton } from "@/components/ui/layout";
import { Tag } from "@/components/ui/status";
import { useI18n, useT } from "@/context/I18nContext";
import { daysLeft, isReminderLate, reminderKindKey, storageStateKey, type StorageEntry } from "@/lib/storage";

/**
 * Fin de garde d'un colis déposé et état des rappels, tels que le Core les donne : aucune date n'est calculée ici.
 * `NONE` (colis retiré, livraison illisible, simple étape) s'affiche sans date et sans erreur.
 */
export function StorageCell({ entry, loading, failed }: { entry: StorageEntry | undefined; loading: boolean; failed: boolean }) {
  const t = useT();
  const { language } = useI18n();
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

  if (!entry) {
    if (loading && !failed) return <Skeleton className="h-4 w-24" />;
    return <span className="text-faint" data-testid="storage-unknown">—</span>;
  }
  if (entry.storageState === "NONE") {
    return <Tag className="normal-case tracking-normal" ><span data-testid="storage-none">{t(storageStateKey("NONE"))}</span></Tag>;
  }

  const left = daysLeft(entry.storageEndsAt);
  const expired = entry.storageState === "EXPIRED";
  return (
    <div className="space-y-1.5" data-testid="storage-cell" data-state={entry.storageState}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <time className="tnum text-ink" dateTime={entry.storageEndsAt ?? undefined}>{fmt(entry.storageEndsAt)}</time>
        <Tag tone={expired ? "bad" : left !== null && left <= 1 ? "warn" : "info"} className="normal-case tracking-normal">
          {expired ? t(storageStateKey("EXPIRED")) : left !== null && left <= 0 ? t("manager.storage.last_day") : left !== null ? t("manager.storage.days_left", { days: left }) : t(storageStateKey("RUNNING"))}
        </Tag>
      </div>
      {entry.storageDays != null && <p className="text-[12px] text-faint">{t("manager.storage.granted", { days: entry.storageDays })}</p>}
      {entry.reminders.length > 0 && (
        <ul className="space-y-0.5" aria-label={t("manager.storage.reminders")}>
          {entry.reminders.map((r) => (
            <li key={r.kind} data-testid={`reminder-${r.kind}`} data-sent={r.sent} className="flex items-center gap-1.5 text-[12px] text-mute">
              {r.sent ? <Check size={12} className="shrink-0 text-ok" aria-hidden /> : <BellRing size={12} className={isReminderLate(r) ? "shrink-0 text-warn" : "shrink-0 text-faint"} aria-hidden />}
              <span>
                {t(reminderKindKey(r.kind))} · {r.sent ? (r.sentAt ? t("manager.storage.sent_at", { date: fmt(r.sentAt) }) : t("manager.storage.sent")) : r.scheduledAt ? t("manager.storage.planned", { date: fmt(r.scheduledAt) }) : t("manager.storage.not_planned")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
