"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { endMaintenance, releaseDriver, retireVehicle, sendToMaintenance } from "@/services/fleetService";
import type { MaintenanceRequest, Vehicle } from "@/types/fleet";

export type VehicleAction = "release" | "maintenance" | "end-maintenance" | "retire";

/**
 * Les actions qui changent l'état d'un véhicule. La mise hors service est irréversible : elle est présentée comme telle
 * (bouton d'alerte, jamais le bouton principal) et demande de retaper l'immatriculation. L'envoi en maintenance demande
 * le motif. Aucune action n'est rejouée : l'erreur reste dans la fenêtre, avec les saisies.
 */
export function VehicleActionDialog({ action, vehicle, pointId, onClose, onDone }: { action: VehicleAction | null; vehicle: Vehicle | null; pointId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [type, setType] = useState<MaintenanceRequest["maintenanceType"]>("PREVENTIVE");
  const [reason, setReason] = useState("");
  const [technician, setTechnician] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (action) { setType("PREVENTIVE"); setReason(""); setTechnician(""); setTyped(""); setError(null); } }, [action, vehicle]);

  const plate = vehicle?.registrationNumber ?? "";
  const ready = action === "maintenance" ? reason.trim().length >= 3 : action === "retire" ? typed.trim().toUpperCase() === plate.toUpperCase() : true;

  async function run() {
    if (!action || !vehicle || busy) return;
    setBusy(true); setError(null);
    try {
      if (action === "release") await releaseDriver(pointId, vehicle.id);
      else if (action === "end-maintenance") await endMaintenance(pointId, vehicle.id);
      else if (action === "retire") await retireVehicle(pointId, vehicle.id);
      else await sendToMaintenance(pointId, vehicle.id, { maintenanceType: type, reason: reason.trim(), technicianName: technician.trim() || undefined });
      toast({ title: t(`fleet.action.${action}.done`), description: plate });
      onDone(); onClose();
    } catch (err) {
      setError(codedErrorText(err, t, "fleet.error", t("fleet.action.failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={action !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        {action && (
          <div className="grid gap-5">
            <DialogHeader>
              <DialogTitle className="font-serif text-[24px] font-normal">{t(`fleet.action.${action}.title`)}</DialogTitle>
              <DialogDescription>{t(`fleet.action.${action}.text`, { plate })}</DialogDescription>
            </DialogHeader>
            {action === "maintenance" && (
              <>
                <Field label={t("fleet.maintenance.type")}>
                  <NativeSelect value={type} onChange={(e) => setType(e.target.value as MaintenanceRequest["maintenanceType"])}>
                    {(["PREVENTIVE", "CORRECTIVE", "EMERGENCY"] as const).map((x) => <option key={x} value={x}>{t(`fleet.maintenance.type.${x}`)}</option>)}
                  </NativeSelect>
                </Field>
                <Field label={t("fleet.maintenance.reason")} required hint={t("fleet.maintenance.reason_hint")}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} autoFocus /></Field>
                <Field label={t("fleet.maintenance.technician")}><Input value={technician} onChange={(e) => setTechnician(e.target.value)} /></Field>
              </>
            )}
            {action === "retire" && (
              <>
                <Notice tone="warn" title={t("fleet.action.retire.warning")}>{t("fleet.action.retire.warning_text")}</Notice>
                <Field label={t("fleet.action.retire.confirm", { plate })} required><Input value={typed} onChange={(e) => setTyped(e.target.value)} className="font-mono uppercase" autoFocus autoComplete="off" /></Field>
              </>
            )}
            {error && <Notice tone="bad" title={t("fleet.action.failed")}>{error}</Notice>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
              <Button onClick={run} loading={busy} disabled={!ready} variant={action === "retire" ? "destructive" : "default"}>{t(`fleet.action.${action}.cta`)}</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
