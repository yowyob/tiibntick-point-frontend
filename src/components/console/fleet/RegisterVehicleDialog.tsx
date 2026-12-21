"use client";

import { useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckRow, Field, NativeSelect } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { registerVehicle } from "@/services/fleetService";
import { VEHICLE_TYPES, type VehicleType } from "@/types/fleet";

type Draft = { plate: string; brand: string; model: string; year: string; type: VehicleType; weight: string; volume: string; cold: boolean };
const blank = (): Draft => ({ plate: "", brand: "", model: "", year: String(new Date().getFullYear()), type: "MOTORCYCLE", weight: "", volume: "", cold: false });

/** Enregistrer un véhicule de la flotte. Le Core place le véhicule dans l'antenne du point : on n'envoie ni agence ni organisation. */
export function RegisterVehicleDialog({ open, pointId, onClose, onDone }: { open: boolean; pointId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [d, setD] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setD(blank()); setError(null); } }, [open]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const year = Number(d.year), weight = Number(d.weight), volume = Number(d.volume);
  const valid = d.plate.trim() && d.brand.trim() && d.model.trim() && year >= 1980 && year <= new Date().getFullYear() + 1 && weight > 0 && volume > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError(null);
    try {
      const v = await registerVehicle(pointId, { registrationNumber: d.plate.trim().toUpperCase(), brand: d.brand.trim(), model: d.model.trim(), yearOfManufacture: year, type: d.type, maxWeightKg: weight, maxVolumeM3: volume, hasRefrigeration: d.cold });
      toast({ title: t("fleet.register.done"), description: v.registrationNumber });
      onDone(); onClose();
    } catch (err) {
      setError(codedErrorText(err, t, "fleet.error", t("fleet.register.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal"><Truck size={20} className="text-accent-strong" aria-hidden />{t("fleet.register.title")}</DialogTitle>
            <DialogDescription>{t("fleet.register.text")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("fleet.field.plate")} required><Input value={d.plate} onChange={(e) => set("plate", e.target.value)} className="font-mono uppercase" autoFocus /></Field>
            <Field label={t("fleet.field.type")} required>
              <NativeSelect value={d.type} onChange={(e) => set("type", e.target.value as VehicleType)}>
                {VEHICLE_TYPES.map((x) => <option key={x} value={x}>{t(`fleet.type.${x}`)}</option>)}
              </NativeSelect>
            </Field>
            <Field label={t("fleet.field.brand")} required><Input value={d.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
            <Field label={t("fleet.field.model")} required><Input value={d.model} onChange={(e) => set("model", e.target.value)} /></Field>
            <Field label={t("fleet.field.year")} required><Input type="number" inputMode="numeric" value={d.year} onChange={(e) => set("year", e.target.value)} /></Field>
            <span className="hidden sm:block" />
            <Field label={t("fleet.field.weight")} required hint={t("fleet.field.weight_hint")}><Input type="number" min={0} step="any" inputMode="decimal" value={d.weight} onChange={(e) => set("weight", e.target.value)} /></Field>
            <Field label={t("fleet.field.volume")} required hint={t("fleet.field.volume_hint")}><Input type="number" min={0} step="any" inputMode="decimal" value={d.volume} onChange={(e) => set("volume", e.target.value)} /></Field>
          </div>
          <CheckRow checked={d.cold} onChange={(v) => set("cold", v)} hint={t("fleet.field.cold_hint")}>{t("fleet.field.cold")}</CheckRow>
          {error && <Notice tone="bad" title={t("fleet.register.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button type="submit" loading={busy} disabled={!valid}>{t("fleet.register.cta")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
