"use client";

import { useEffect, useState } from "react";
import { KeyRound, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { deposit, pickup } from "@/services/managerService";
import { cn } from "@/lib/utils";

export type HandoverMode = "deposit" | "pickup";
const METHODS = ["qr_scan", "otp_code", "manual_id_check"] as const;

/**
 * Enregistrer un dépôt ou confirmer un retrait. Une écriture : le bouton est occupé pendant l'envoi, l'erreur reste dans
 * la fenêtre avec les saisies, et rien n'est rejoué automatiquement (un second clic est un choix de la personne).
 */
export function HandoverDialog({ mode, trackingNumber, relayPointId, onClose, onDone }: { mode: HandoverMode | null; trackingNumber?: string; relayPointId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const { toast } = useToast();
  const [tracking, setTracking] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("qr_scan");
  const [reference, setReference] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode) { setTracking(trackingNumber ?? ""); setReference(""); setOtp(""); setError(null); setMethod("qr_scan"); }
  }, [mode, trackingNumber]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mode || !tracking.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "deposit") {
        await deposit({ trackingNumber: tracking.trim(), relayPointId, driverId: user?.id ?? "", verificationMethod: method, verificationReference: reference.trim() || undefined });
        toast({ title: t("manager.handover.deposit_done"), description: tracking.trim().slice(0, 8) + "…" });
      } else {
        await pickup({ trackingNumber: tracking.trim(), relayPointId, recipientOtp: otp.trim() });
        toast({ title: t("manager.handover.pickup_done"), description: tracking.trim().slice(0, 8) + "…" });
      }
      onDone();
      onClose();
    } catch (err) {
      setError(errorText(err, t("manager.handover.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={mode !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal">
              {mode === "deposit" ? <ScanLine size={20} className="text-accent-strong" aria-hidden /> : <KeyRound size={20} className="text-accent-strong" aria-hidden />}
              {mode === "deposit" ? t("manager.handover.deposit_title") : t("manager.handover.pickup_title")}
            </DialogTitle>
            <DialogDescription>{mode === "deposit" ? t("manager.handover.deposit_text") : t("manager.handover.pickup_text")}</DialogDescription>
          </DialogHeader>

          <Field label={t("manager.handover.tracking")} required hint={t("manager.handover.tracking_hint")}>
            <Input value={tracking} onChange={(e) => setTracking(e.target.value)} readOnly={Boolean(trackingNumber)} className="font-mono" autoFocus={!trackingNumber} />
          </Field>

          {mode === "deposit" ? (
            <>
              <fieldset>
                <legend className="mb-2 text-[13px] font-medium text-ink">{t("manager.handover.method")}</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {METHODS.map((m) => (
                    <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={cn("rounded-lg border px-3 py-2 text-left text-[13px] transition-colors", method === m ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute hover:border-faint/50")}>{t(`manager.handover.method.${m}`)}</button>
                  ))}
                </div>
              </fieldset>
              <Field label={t("manager.handover.reference")}><Input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
            </>
          ) : (
            <Field label={t("manager.handover.otp")} required hint={t("manager.handover.otp_hint")}>
              <Input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" className="font-mono tracking-[0.3em]" autoFocus={Boolean(trackingNumber)} />
            </Field>
          )}

          {error && <Notice tone="bad" title={t("manager.handover.failed_title")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button type="submit" loading={busy} disabled={!tracking.trim() || (mode === "pickup" && !otp.trim())}>{mode === "deposit" ? t("manager.handover.deposit_cta") : t("manager.handover.pickup_cta")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
