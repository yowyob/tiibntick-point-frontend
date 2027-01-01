"use client";

import { Notice } from "@/components/ui/layout";
import { useI18n, useT } from "@/context/I18nContext";
import { closureState, daysUntil, formatDay, nextClosure, todayIn } from "@/lib/closures";
import type { Schedule } from "@/services/managerService";

/** Sur la fiche du point : la fermeture exceptionnelle en cours, ou celle qui arrive dans les 14 prochains jours. */
export function ClosureNotice({ schedule, onOpen }: { schedule: Schedule | undefined; onOpen: () => void }) {
  const t = useT();
  const { language } = useI18n();
  if (!schedule) return null;
  const today = todayIn(schedule.timezone);
  const next = nextClosure(schedule.closures, today);
  if (!next) return null;
  const ongoing = closureState(next, today) === "ongoing";
  if (!ongoing && daysUntil(next.startsOn, today) > 14) return null;
  const range = next.startsOn === next.endsOn ? formatDay(next.startsOn, language) : t("manager.closures.range", { from: formatDay(next.startsOn, language), to: formatDay(next.endsOn, language) });
  return (
    <div className="mb-6">
      <Notice tone="warn" title={t(ongoing ? "manager.closures.notice.ongoing" : "manager.closures.notice.upcoming")}>
        <span>{range}{next.label ? ` · ${next.label}` : ""} </span>
        <button type="button" onClick={onOpen} className="underline underline-offset-2">{t("manager.closures.notice.manage")}</button>
      </Notice>
    </div>
  );
}
