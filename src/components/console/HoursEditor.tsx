"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice, Panel } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { DAYS, saveHours, type OpeningHour } from "@/services/managerService";
import { cn } from "@/lib/utils";

const DEFAULT: OpeningHour[] = DAYS.map((d) => ({ dayOfWeek: d, openTime: "08:00", closeTime: "18:00", isClosed: d === "SUNDAY" }));
const hhmm = (v: string | null | undefined) => (v ? v.slice(0, 5) : "");

/** Les sept jours : ouvert ou fermé, de quelle heure à quelle heure. L'enregistrement est une écriture : erreur dans le bloc, saisies gardées. */
export function HoursEditor({ pointId, initial }: { pointId: string; initial: OpeningHour[] }) {
  const t = useT();
  const { toast } = useToast();
  const [week, setWeek] = useState<OpeningHour[]>(DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    // Les jours que le Core ne connaît pas encore gardent le gabarit par défaut.
    setWeek(DAYS.map((d) => { const found = initial.find((h) => h.dayOfWeek === d); return found ? { ...found, openTime: hhmm(found.openTime), closeTime: hhmm(found.closeTime) } : DEFAULT.find((x) => x.dayOfWeek === d)!; }));
    setDirty(false);
  }, [initial]);

  const patch = (day: OpeningHour["dayOfWeek"], p: Partial<OpeningHour>) => { setWeek((w) => w.map((h) => (h.dayOfWeek === day ? { ...h, ...p } : h))); setDirty(true); };
  const invalid = week.some((h) => !h.isClosed && (!h.openTime || !h.closeTime || h.openTime >= h.closeTime));

  async function save() {
    setBusy(true); setError(null);
    try {
      await saveHours(pointId, week.map((h) => ({ ...h, openTime: h.isClosed ? null : h.openTime, closeTime: h.isClosed ? null : h.closeTime })));
      setDirty(false);
      toast({ title: t("manager.hours.saved") });
    } catch (e) {
      setError(errorText(e, t("manager.hours.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Panel title={t("manager.hours.title")} description={t("manager.hours.text")} actions={<Button onClick={save} loading={busy} disabled={!dirty || invalid}>{t("common.save")}</Button>}>
      <ul className="divide-y divide-hair">
        {week.map((h) => (
          <li key={h.dayOfWeek} className="grid grid-cols-[110px_1fr] items-center gap-3 py-2.5 sm:grid-cols-[130px_120px_1fr]">
            <span className="text-[14px] text-ink">{t(`day.${h.dayOfWeek}`)}</span>
            <label className="flex items-center gap-2 text-[13px] text-mute">
              <input type="checkbox" checked={!h.isClosed} onChange={(e) => patch(h.dayOfWeek, { isClosed: !e.target.checked })} className="size-4 accent-[var(--accent-strong)]" />
              {h.isClosed ? t("manager.hours.closed") : t("manager.hours.open")}
            </label>
            <div className={cn("col-span-2 flex items-center gap-2 sm:col-span-1", h.isClosed && "pointer-events-none opacity-40")}>
              <input type="time" aria-label={t("manager.hours.from")} value={h.openTime ?? ""} onChange={(e) => patch(h.dayOfWeek, { openTime: e.target.value })} className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] tnum" />
              <span className="text-faint" aria-hidden>→</span>
              <input type="time" aria-label={t("manager.hours.to")} value={h.closeTime ?? ""} onChange={(e) => patch(h.dayOfWeek, { closeTime: e.target.value })} className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] tnum" />
            </div>
          </li>
        ))}
      </ul>
      {invalid && <p role="alert" className="mt-3 text-[12.5px] text-bad">{t("manager.hours.invalid")}</p>}
      {error && <div className="mt-4"><Notice tone="bad" title={t("manager.hours.failed")}>{error}</Notice></div>}
    </Panel>
  );
}
