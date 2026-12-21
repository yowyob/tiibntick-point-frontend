"use client";

import { useEffect, useState } from "react";
import { Search, Star, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { NoResults, SkeletonLines } from "@/components/ui/states";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { useDebounced } from "@/lib/client/use-query";
import { cn } from "@/lib/utils";
import { assignDriver, searchDrivers } from "@/services/fleetService";
import type { DriverCandidate, Vehicle } from "@/types/fleet";

export const driverName = (d?: { firstName?: string | null; lastName?: string | null } | null) => [d?.firstName, d?.lastName].filter(Boolean).join(" ");

/**
 * Choisir le conducteur d'un véhicule : on cherche un livreur agréé par son nom et on le choisit dans la liste — jamais
 * d'identifiant à taper. Le Core ne donne ni téléphone ni e-mail ; il refuse un livreur non agréé ou inactif.
 */
export function AssignDriverDialog({ vehicle, pointId, onClose, onDone }: { vehicle: Vehicle | null; pointId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim(), 350);
  const [found, setFound] = useState<DriverCandidate[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<DriverCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (vehicle) { setQ(""); setFound(null); setChosen(null); setError(null); setSearchError(null); } }, [vehicle]);
  useEffect(() => {
    if (!vehicle || query.length < 2) { setFound(null); return; }
    let live = true;
    setFound(null); setSearchError(null);
    searchDrivers(pointId, query).then((r) => live && setFound(r), (e) => live && setSearchError(codedErrorText(e, t, "fleet.error", t("fleet.assign.search_failed"))));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, vehicle, pointId]);

  async function confirm() {
    if (!vehicle || !chosen || busy) return;
    setBusy(true); setError(null);
    try {
      await assignDriver(pointId, vehicle.id, chosen.id);
      toast({ title: t("fleet.assign.done"), description: `${driverName(chosen)} · ${vehicle.registrationNumber}` });
      onDone(); onClose();
    } catch (err) {
      setError(codedErrorText(err, t, "fleet.error", t("fleet.assign.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={vehicle !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <div className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal"><UserRound size={20} className="text-accent-strong" aria-hidden />{t("fleet.assign.title")}</DialogTitle>
            <DialogDescription>{t("fleet.assign.text", { plate: vehicle?.registrationNumber ?? "" })}</DialogDescription>
          </DialogHeader>
          <Field label={t("fleet.assign.search")} hint={t("fleet.assign.search_hint")}>
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
              <Input value={q} onChange={(e) => { setQ(e.target.value); setChosen(null); }} className="pl-9" autoFocus />
            </div>
          </Field>
          <div className="min-h-[120px]" aria-live="polite">
            {query.length < 2 ? (
              <p className="py-6 text-center text-[13px] text-faint">{t("fleet.assign.type_more")}</p>
            ) : searchError ? (
              <Notice tone="bad">{searchError}</Notice>
            ) : found === null ? (
              <SkeletonLines lines={3} />
            ) : found.length === 0 ? (
              <NoResults query={query} onClear={() => setQ("")} />
            ) : (
              <ul className="grid gap-2" role="listbox" aria-label={t("fleet.assign.search")}>
                {found.map((d) => (
                  <li key={d.id}>
                    <button type="button" role="option" aria-selected={chosen?.id === d.id} onClick={() => setChosen(d)} className={cn("flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors", chosen?.id === d.id ? "border-accent/60 bg-accent-soft/60" : "border-line hover:border-faint/50")}>
                      <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-ink">{driverName(d) || t("fleet.driver.unnamed")}</span>
                        <span className="text-[12.5px] text-mute">{t("fleet.assign.deliveries", { n: d.totalDeliveries ?? 0 })}</span></span>
                      {d.rating != null && <span className="inline-flex items-center gap-1 text-[13px] text-mute"><Star size={13} className="text-accent-strong" aria-hidden />{d.rating.toFixed(1)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {error && <Notice tone="bad" title={t("fleet.assign.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button onClick={confirm} loading={busy} disabled={!chosen}>{t("fleet.assign.cta")}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
