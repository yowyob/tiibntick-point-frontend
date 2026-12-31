"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { MAX_PICTURES, pictureName, pictureSrc } from "@/lib/pictures";
import { addVehiclePhoto, removeVehiclePhoto } from "@/services/fleetService";
import type { Vehicle } from "@/types/fleet";

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Les images d'un véhicule de la flotte, six au plus (D-406). Le dépôt et le retrait sont des écritures : l'erreur reste
 * dans la fenêtre, rien n'est rejoué ; le retrait demande une confirmation.
 */
export function VehiclePhotosDialog({ vehicle, pointId, onClose, onDone }: { vehicle: Vehicle | null; pointId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<string[]>([]);
  const [busy, setBusy] = useState<string>();
  const [confirming, setConfirming] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setUrls(vehicle?.photoUrls ?? []); setBusy(undefined); setConfirming(undefined); setError(null); }, [vehicle]);

  const full = urls.length >= MAX_PICTURES;

  async function add(file: File | undefined) {
    if (!file || !vehicle) return;
    if (!file.type.startsWith("image/")) return setError(t("manager.visuals.not_image"));
    if (file.size > MAX_BYTES) return setError(t("manager.visuals.too_big"));
    setBusy("add"); setError(null);
    try {
      const saved = await addVehiclePhoto(pointId, vehicle.id, file);
      setUrls(saved.photoUrls ?? []);
      toast({ title: t("manager.visuals.saved"), description: vehicle.registrationNumber });
      onDone();
    } catch (err) {
      setError(codedErrorText(err, t, "fleet.error", t("manager.visuals.failed")));
    } finally { setBusy(undefined); }
  }

  async function remove(url: string) {
    const name = pictureName(url);
    if (!name || !vehicle) return;
    setBusy(`remove:${name}`); setConfirming(undefined); setError(null);
    try {
      const saved = await removeVehiclePhoto(pointId, vehicle.id, name);
      setUrls(saved.photoUrls ?? []);
      toast({ title: t("manager.visuals.removed"), description: vehicle.registrationNumber });
      onDone();
    } catch (err) {
      setError(codedErrorText(err, t, "fleet.error", t("manager.visuals.remove_failed")));
    } finally { setBusy(undefined); }
  }

  return (
    <Dialog open={!!vehicle} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("fleet.photos.title", { plate: vehicle?.registrationNumber ?? "" })}</DialogTitle>
          <DialogDescription>{t("fleet.photos.text")}</DialogDescription>
        </DialogHeader>
        {error && <Notice tone="bad">{error}</Notice>}
        <p className="text-[12.5px] text-mute tnum" aria-live="polite">{t("manager.visuals.count", { count: urls.length, max: MAX_PICTURES })}</p>
        {urls.length === 0 ? (
          <div className="grid h-28 place-items-center rounded-xl border border-dashed border-line text-[13px] text-mute">{t("fleet.photos.none")}</div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-3">
            {urls.map((url) => {
              const name = pictureName(url) ?? url;
              return (
                <li key={url} className="space-y-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pictureSrc(url)} alt={t("fleet.photos.alt", { plate: vehicle?.registrationNumber ?? "" })} loading="lazy" className="h-28 w-full rounded-xl border border-line object-cover" />
                  {confirming === name ? (
                    <div className="flex gap-2">
                      <Button variant="destructive" size="sm" loading={busy === `remove:${name}`} onClick={() => void remove(url)}>{t("manager.visuals.remove")}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirming(undefined)}>{t("common.cancel")}</Button>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" aria-label={t("manager.visuals.remove_label")} onClick={() => setConfirming(name)}>{t("manager.visuals.remove")}</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <input ref={input} type="file" accept="image/*" className="sr-only" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" loading={busy === "add"} disabled={full} onClick={() => input.current?.click()}>{t("manager.visuals.add_gallery")}</Button>
          {full && <p className="text-[12.5px] text-mute">{t("fleet.photos.full")}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
