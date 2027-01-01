"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { saveCapacity } from "@/services/managerService";

/** Modifier la capacité d'accueil du point : combien de colis il peut tenir à la fois (jamais en dessous de ce qu'il garde). */
export function CapacityDialog({ pointId, open, capacity, held, onClose, onSaved }: { pointId: string; open: boolean; capacity: number; held: number; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [value, setValue] = useState(String(capacity || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setValue(String(capacity || "")); setError(null); } }, [open, capacity]);

  const n = Number(value);
  const integer = value.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= 10_000;
  const belowHeld = integer && n < held;
  const unchanged = integer && n === capacity;
  const hint = !integer ? t("manager.capacity.invalid") : belowHeld ? t("manager.capacity.below_held", { held }) : null;

  async function save() {
    setBusy(true); setError(null);
    try {
      await saveCapacity(pointId, n);
      toast({ title: t("manager.capacity.saved", { count: n }) });
      onSaved();
      onClose();
    } catch (e) { setError(errorText(e, t("manager.capacity.failed"))); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("manager.capacity.title")}</DialogTitle>
          <DialogDescription>{t("manager.capacity.text", { held })}</DialogDescription>
        </DialogHeader>
        <Field label={t("manager.capacity.label")} hint={t("manager.capacity.hint")} error={hint && value !== String(capacity) ? hint : undefined}>
          <Input type="number" min={1} step={1} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </Field>
        {error && <Notice tone="bad" title={t("manager.capacity.failed")}>{error}</Notice>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
          <Button onClick={save} loading={busy} disabled={!integer || belowHeld || unchanged}>{t("common.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
