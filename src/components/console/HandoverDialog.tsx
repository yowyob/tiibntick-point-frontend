"use client";

import { useEffect, useRef, useState } from "react";
import { KeyRound, MessageSquare, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { blockSecondsFrom, formatCountdown, forgetBlock, handoverErrorKey, handoverProblemParams, type HandoverProblem, isSixDigits, readHandoverProblem, rememberBlock, remainingBlockSeconds } from "@/lib/parcelCodes";
import { deposit, pickup } from "@/services/managerService";
import { cn } from "@/lib/utils";
import { TrackLink } from "@/components/ui/track-link";

export type HandoverMode = "deposit" | "pickup";
/** L'identifiant d'une livraison (ce que le code QR contient) : un UUID. Saisi à la main, il est vérifié avant tout envoi. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METHODS = ["qr_scan", "otp_code", "manual_id_check"] as const;

/** Secondes restantes d'un blocage (5 codes faux = 15 min) : décompte à la seconde, 0 quand il est levé. Rien n'est renvoyé tout seul à la fin. */
function useBlockCountdown(key: string | null): [number, (seconds: number) => void] {
  const [left, setLeft] = useState(() => (key ? remainingBlockSeconds(key) : 0));
  useEffect(() => { setLeft(key ? remainingBlockSeconds(key) : 0); }, [key]);
  // Le décompte ne tourne que pendant un blocage : il démarre quand le Core en annonce un (même plusieurs minutes après
  // l'ouverture de la fenêtre) et s'arrête à zéro.
  const blocked = left > 0;
  useEffect(() => {
    if (!key || !blocked) return;
    const id = setInterval(() => {
      const next = remainingBlockSeconds(key);
      setLeft(next);
      if (next === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [key, blocked]);
  const start = (seconds: number) => {
    if (!key) return;
    rememberBlock(key, seconds);
    setLeft(remainingBlockSeconds(key));
  };
  return [left, start];
}

/**
 * Enregistrer un dépôt ou confirmer un retrait. Une écriture : le bouton est occupé pendant l'envoi, l'erreur reste dans
 * la fenêtre avec les saisies, et rien n'est rejoué automatiquement (un second clic est un choix de la personne).
 * Le code de livraison fait 6 chiffres ; après 5 essais faux le Core bloque l'étape 15 minutes : un compte à rebours
 * remplace alors le bouton, et fermer la fenêtre ne lève pas le blocage.
 */
export function HandoverDialog({ mode, trackingNumber, trackingCode, relayPointId, onClose, onDone, onMessages }: { mode: HandoverMode | null; trackingNumber?: string; trackingCode?: string; relayPointId: string; onClose: () => void; onDone: () => void; onMessages?: (trackingNumber: string) => void }) {
  const t = useT();
  const { user } = useAuth();
  const { toast } = useToast();
  const [tracking, setTracking] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("qr_scan");
  const [reference, setReference] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [idError, setIdError] = useState(false);
  const [error, setError] = useState<{ text: string; field: boolean } | null>(null);
  // Refus propre au relais (fermé, plein) : l'écran montre le détail, et le personnel peut passer outre une fermeture au retrait.
  const [problem, setProblem] = useState<HandoverProblem | null>(null);
  const [override, setOverride] = useState("");
  const otpRef = useRef<HTMLInputElement>(null);
  const blockKey = mode === "pickup" && tracking.trim() ? `${relayPointId}:${tracking.trim()}` : null;
  const [blocked, startBlock] = useBlockCountdown(blockKey);
  const wasBlocked = useRef(false);

  useEffect(() => {
    if (mode) { setTracking(trackingNumber ?? ""); setReference(""); setOtp(""); setError(null); setProblem(null); setOverride(""); setMethod("qr_scan"); setIdError(false); }
  }, [mode, trackingNumber]);

  // Le blocage est levé : on le dit, la saisie reste, et le focus revient au champ du code. Rien n'est envoyé.
  useEffect(() => {
    if (wasBlocked.current && blocked === 0) { setError(null); otpRef.current?.focus(); }
    wasBlocked.current = blocked > 0;
  }, [blocked]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mode || !tracking.trim() || busy || blocked > 0) return;
    if (mode === "pickup" && !isSixDigits(otp.trim())) return;
    if (!trackingNumber && !UUID.test(tracking.trim())) { setIdError(true); return; }
    setBusy(true);
    setError(null);
    setProblem(null);
    try {
      if (mode === "deposit") {
        await deposit({ trackingNumber: tracking.trim(), relayPointId, driverId: user?.id ?? "", verificationMethod: method, verificationReference: reference.trim() || undefined });
        toast({ title: t("manager.handover.deposit_done"), description: tracking.trim().slice(0, 8) + "…" });
      } else {
        await pickup({ trackingNumber: tracking.trim(), relayPointId, recipientOtp: otp.trim(), ...(override.trim().length >= 3 ? { overrideReason: override.trim().slice(0, 500) } : {}) });
        toast({ title: t("manager.handover.pickup_done"), description: tracking.trim().slice(0, 8) + "…" });
      }
      onDone();
      onClose();
    } catch (err) {
      const found = readHandoverProblem(err);
      if (found?.kind === "BLOCKED") startBlock(blockSecondsFrom(err));
      else if (blockKey) forgetBlock(blockKey);
      setProblem(found);
      const params = found ? handoverProblemParams(found, t) : {};
      setError({ text: t(handoverErrorKey(err), Object.keys(params).length ? params : undefined), field: found?.kind === "INVALID" || found?.kind === "BLOCKED" });
      if (mode === "pickup" && found?.kind !== "BLOCKED" && found?.kind !== "RELAY_CLOSED") otpRef.current?.focus();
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
            {trackingCode && <div><TrackLink code={trackingCode} /></div>}
          </DialogHeader>

          <Field label={t("manager.handover.tracking")} required hint={t("manager.handover.tracking_hint")} error={idError ? t("manager.handover.tracking_invalid") : undefined}>
            <Input value={tracking} onChange={(e) => { setTracking(e.target.value); setIdError(false); }} readOnly={Boolean(trackingNumber)} className="font-mono" autoFocus={!trackingNumber} />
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
            <>
            <Field label={t("manager.handover.otp")} required hint={blocked > 0 ? undefined : t("manager.handover.otp_hint")} error={error?.field ? error.text : undefined}>
              <Input ref={otpRef} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" className="font-mono tracking-[0.3em]" autoFocus={Boolean(trackingNumber)} disabled={blocked > 0} />
            </Field>
            {blocked > 0 && <p role="timer" aria-live="off" data-testid="block-countdown" className="-mt-2 font-mono text-[13px] text-bad">{t("parcel.handover.retry_in", { time: formatCountdown(blocked) })}</p>}
            {onMessages && tracking.trim() && (
              <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-mute">
                {t("parcel.handover.forwarded_hint")}
                <Button type="button" size="sm" variant="ghost" onClick={() => onMessages(tracking.trim())}><MessageSquare />{t("parcel.handover.open_messages")}</Button>
              </p>
            )}
            </>
          )}

          {error && !error.field && <Notice tone="bad" title={t("manager.handover.failed_title")}>{error.text}</Notice>}
          {problem?.kind === "RELAY_FULL" && problem.nearby.length > 0 && (
            <div className="rounded-lg border border-line p-3 text-[13px]" data-testid="nearby-relays">
              <p className="mb-1 font-medium text-ink">{t("parcel.handover.nearby_title")}</p>
              <ul className="space-y-0.5 text-mute">
                {problem.nearby.map((n) => (
                  <li key={n.relayId}>{t("parcel.handover.nearby_item", { name: n.name, distance: n.distanceKm?.toFixed(1) ?? "?", slots: n.availableSlots ?? "?" })}</li>
                ))}
              </ul>
            </div>
          )}
          {problem?.kind === "RELAY_CLOSED" && mode === "pickup" && (
            <Field label={t("parcel.handover.override_label")} hint={t("parcel.handover.override_help")}>
              <Input value={override} onChange={(e) => setOverride(e.target.value.slice(0, 500))} maxLength={500} data-testid="override-reason" />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            <Button type="submit" loading={busy} disabled={!tracking.trim() || (mode === "pickup" && (!isSixDigits(otp.trim()) || blocked > 0 || (problem?.kind === "RELAY_CLOSED" && override.trim().length < 3)))}>{mode === "deposit" ? t("manager.handover.deposit_cta") : problem?.kind === "RELAY_CLOSED" ? t("parcel.handover.override_action") : t("manager.handover.pickup_cta")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
