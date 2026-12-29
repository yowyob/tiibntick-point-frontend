"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice, Panel } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { addClosure, DAYS, removeClosure, saveSchedule, type OpeningHour, type Schedule } from "@/services/managerService";
import { cn } from "@/lib/utils";

const DEFAULT: OpeningHour[] = DAYS.map((d) => ({ dayOfWeek: d, openTime: "08:00", closeTime: "18:00", isClosed: d === "SUNDAY" }));
const hhmm = (v: string | null | undefined) => (v ? v.slice(0, 5) : "");

const browserZone = (): string => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };
const zones = (): string[] => { try { return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? []; } catch { return []; } };

/**
 * Les sept jours (ouvert ou fermé, de quelle heure à quelle heure), le fuseau et les fermetures que le guichet applique.
 * Hors horaires, le dépôt et le retrait sont refusés (le personnel peut passer outre au retrait, avec un motif journalisé).
 * Sans horaire déclaré le point est toujours ouvert. L'enregistrement est une écriture : erreur dans le bloc, saisies gardées.
 */
export function HoursEditor({ pointId, initial, onChanged }: { pointId: string; initial: Schedule; onChanged?: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [week, setWeek] = useState<OpeningHour[]>(DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [timezone, setTimezone] = useState("");
  const [closure, setClosure] = useState({ startsOn: "", endsOn: "", label: "" });
  const [closureBusy, setClosureBusy] = useState(false);
  const [closureError, setClosureError] = useState<string | null>(null);
  const zoneList = useMemo(zones, []);

  useEffect(() => {
    // Les jours que le Core ne connaît pas encore gardent le gabarit par défaut.
    setWeek(DAYS.map((d) => { const found = initial.hours.find((h) => h.dayOfWeek === d); return found ? { ...found, openTime: hhmm(found.openTime), closeTime: hhmm(found.closeTime) } : DEFAULT.find((x) => x.dayOfWeek === d)!; }));
    setTimezone(initial.timezone || browserZone());
    setDirty(false);
  }, [initial]);

  const patch = (day: OpeningHour["dayOfWeek"], p: Partial<OpeningHour>) => { setWeek((w) => w.map((h) => (h.dayOfWeek === day ? { ...h, ...p } : h))); setDirty(true); };
  const invalid = week.some((h) => !h.isClosed && (!h.openTime || !h.closeTime || h.openTime >= h.closeTime));
  const anyOpen = week.some((h) => !h.isClosed);
  const zoneMissing = anyOpen && !timezone.trim();

  async function save() {
    setBusy(true); setError(null);
    try {
      await saveSchedule(pointId, timezone, week.map((h) => ({ ...h, openTime: h.isClosed ? null : h.openTime, closeTime: h.isClosed ? null : h.closeTime })));
      setDirty(false);
      toast({ title: t("manager.hours.saved") });
      onChanged?.();
    } catch (e) {
      setError(errorText(e, t("manager.hours.failed")));
    } finally { setBusy(false); }
  }

  async function addNewClosure() {
    if (closureBusy) return;
    setClosureBusy(true); setClosureError(null);
    try {
      await addClosure(pointId, { startsOn: closure.startsOn, endsOn: closure.endsOn, label: closure.label.trim() || undefined });
      setClosure({ startsOn: "", endsOn: "", label: "" });
      toast({ title: t("manager.closures.added") });
      onChanged?.();
    } catch (e) {
      setClosureError(errorText(e, t("manager.closures.failed")));
    } finally { setClosureBusy(false); }
  }

  async function dropClosure(id: string) {
    setClosureError(null);
    try {
      await removeClosure(pointId, id);
      toast({ title: t("manager.closures.removed") });
      onChanged?.();
    } catch (e) {
      setClosureError(errorText(e, t("manager.closures.failed")));
    }
  }

  const closureValid = /^\d{4}-\d{2}-\d{2}$/.test(closure.startsOn) && /^\d{4}-\d{2}-\d{2}$/.test(closure.endsOn) && closure.endsOn >= closure.startsOn;

  return (
    <div className="space-y-6">
    {!initial.declared && <Notice tone="warn" title={t("manager.hours.undeclared_title")}>{t("manager.hours.undeclared_text")}</Notice>}
    {initial.declared && !initial.openNow && (
      <Notice tone="warn" title={t("manager.hours.closed_now")}>
        {initial.nextOpening ? t("manager.hours.reopens", { when: new Date(initial.nextOpening).toLocaleString() }) : ""}
      </Notice>
    )}
    <Panel title={t("manager.hours.title")} description={t("manager.hours.text")} actions={<Button onClick={save} loading={busy} disabled={!dirty || invalid || zoneMissing}>{t("common.save")}</Button>}>
      <label className="mb-3 flex flex-col gap-1 text-[13px] text-mute sm:max-w-sm">
        {t("manager.hours.timezone")}
        <input list="relay-timezones" value={timezone} onChange={(e) => { setTimezone(e.target.value); setDirty(true); }} aria-invalid={zoneMissing} placeholder="Africa/Douala" className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] text-ink" />
        <datalist id="relay-timezones">{zoneList.map((z) => <option key={z} value={z} />)}</datalist>
      </label>
      {zoneMissing && <p role="alert" className="mb-2 text-[12.5px] text-bad">{t("manager.hours.timezone_required")}</p>}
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

    <Panel title={t("manager.closures.title")} description={t("manager.closures.text")}>
      {initial.closures.length === 0 ? <p className="text-[13px] text-mute">{t("manager.closures.none")}</p> : (
        <ul className="divide-y divide-hair">
          {initial.closures.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-[14px]">
              <span>{c.startsOn === c.endsOn ? c.startsOn : `${c.startsOn} → ${c.endsOn}`}{c.label ? ` · ${c.label}` : ""}</span>
              <Button size="sm" variant="ghost" onClick={() => dropClosure(c.id)}>{t("manager.closures.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-[150px_150px_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-1 text-[13px] text-mute">{t("manager.closures.from")}
          <input type="date" value={closure.startsOn} onChange={(e) => setClosure((c) => ({ ...c, startsOn: e.target.value, endsOn: c.endsOn || e.target.value }))} className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] text-ink" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-mute">{t("manager.closures.to")}
          <input type="date" value={closure.endsOn} min={closure.startsOn} onChange={(e) => setClosure((c) => ({ ...c, endsOn: e.target.value }))} className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] text-ink" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-mute">{t("manager.closures.label")}
          <input value={closure.label} maxLength={200} onChange={(e) => setClosure((c) => ({ ...c, label: e.target.value }))} className="h-9 rounded-lg border border-border bg-card px-2 text-[14px] text-ink" />
        </label>
        <Button onClick={addNewClosure} loading={closureBusy} disabled={!closureValid}>{t("manager.closures.add")}</Button>
      </div>
      {closureError && <div className="mt-4"><Notice tone="bad" title={t("manager.closures.failed")}>{closureError}</Notice></div>}
    </Panel>
    </div>
  );
}
