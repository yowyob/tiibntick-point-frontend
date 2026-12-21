"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/layout";
import { SkeletonLines } from "@/components/ui/states";
import { useI18n, useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { codedErrorText } from "@/lib/client/coded-errors";
import { confirmSelection, startSelection } from "@/services/shipmentService";
import type { SelectionChallenge, ShipmentResponse } from "@/types/shipments";

/**
 * Choisir un livreur en sécurisant le prix : le Core crée l'intention de paiement (le Kernel envoie un code), la personne
 * saisit le code, la confirmation élit le livreur. Espèces : confirmation sans code. Vers un point relais payé par
 * séquestre, un second code confirme la garantie de retour. Rien n'est rejoué tout seul : une confirmation ratée reste
 * dans la fenêtre avec les codes saisis.
 */
export function SelectionDialog({ target, pointId, announcementId, onClose, onDone }: { target: ShipmentResponse | null; pointId: string; announcementId: string; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const { language } = useI18n();
  const { toast } = useToast();
  const [challenge, setChallenge] = useState<SelectionChallenge | null>(null);
  const [code, setCode] = useState("");
  const [guaranteeCode, setGuaranteeCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const begin = useCallback(async () => {
    if (!target) return;
    setLoading(true); setError(null); setChallenge(null); setCode(""); setGuaranteeCode("");
    try { setChallenge(await startSelection(pointId, announcementId, target.subscriptionId)); }
    catch (e) { setError(codedErrorText(e, t, "shipment.selection.error", t("shipment.selection.start_failed"))); }
    finally { setLoading(false); }
  }, [target, pointId, announcementId, t]);
  useEffect(() => { if (target) void begin(); else { setChallenge(null); setError(null); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [target]);

  const needPrice = challenge?.mode === "ESCROW";
  const needGuarantee = needPrice && !!challenge?.guarantee;
  const ready = !!challenge && (!needPrice || code.trim().length >= 4) && (!needGuarantee || guaranteeCode.trim().length >= 4);
  const money = (n?: number) => (n == null ? "" : new Intl.NumberFormat(language).format(Math.round(n)));

  async function confirm() {
    if (!challenge || !target || busy) return;
    setBusy(true); setError(null);
    try {
      await confirmSelection(pointId, announcementId, target.subscriptionId, {
        intentId: challenge.intentId, challengeToken: challenge.challengeToken, code: needPrice ? code.trim() : undefined,
        guaranteeChallengeToken: challenge.guarantee?.challengeToken, guaranteeCode: needGuarantee ? guaranteeCode.trim() : undefined,
      });
      toast({ title: t("shipment.selection.done"), description: `${target.firstName} ${target.lastName}`.trim() });
      onDone(); onClose();
    } catch (e) {
      setError(codedErrorText(e, t, "shipment.selection.error", t("shipment.selection.confirm_failed")));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <div className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[24px] font-normal"><ShieldCheck size={20} className="text-accent-strong" aria-hidden />{t("shipment.selection.title")}</DialogTitle>
            <DialogDescription>{t("shipment.selection.text")}</DialogDescription>
          </DialogHeader>
          {loading && <SkeletonLines lines={3} />}
          {challenge && target && (
            <div className="grid gap-4">
              <dl className="grid gap-1.5 rounded-lg border border-line bg-sunken p-3 text-[13.5px]">
                <div className="flex justify-between"><dt className="text-mute">{t("shipment.selection.courier")}</dt><dd className="font-medium text-ink">{`${target.firstName} ${target.lastName}`.trim()}</dd></div>
                <div className="flex justify-between"><dt className="text-mute">{t("shipment.selection.amount")}</dt><dd className="tnum font-medium text-ink">{money(challenge.amount)} {challenge.currency}</dd></div>
                {challenge.platformShare != null && <div className="flex justify-between"><dt className="text-mute">{t("shipment.selection.platform_share")}</dt><dd className="tnum">{money(challenge.platformShare)} {challenge.currency}</dd></div>}
                {challenge.courierShare != null && <div className="flex justify-between"><dt className="text-mute">{t("shipment.selection.courier_share")}</dt><dd className="tnum">{money(challenge.courierShare)} {challenge.currency}</dd></div>}
              </dl>
              {challenge.mode === "CASH" && <p className="text-[13px] text-mute">{t("shipment.selection.cash")}</p>}
              {challenge.mode === "FUND" && <p className="text-[13px] text-mute">{t("shipment.selection.fund")}</p>}
              {needPrice && (
                <Field label={t("shipment.selection.code")} hint={t("shipment.selection.code_hint") + (challenge.codePreview ? ` (${challenge.codePreview})` : "")}>
                  <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} inputMode="numeric" autoComplete="one-time-code" className="text-center font-mono text-lg tracking-[0.4em]" autoFocus />
                </Field>
              )}
              {needGuarantee && challenge.guarantee && (
                <Field label={t("shipment.selection.guarantee_code")} hint={t("shipment.selection.guarantee_hint", { amount: money(challenge.guarantee.amount), currency: challenge.currency }) + (challenge.guarantee.codePreview ? ` (${challenge.guarantee.codePreview})` : "")}>
                  <Input value={guaranteeCode} onChange={(e) => setGuaranteeCode(e.target.value.replace(/\D/g, ""))} inputMode="numeric" autoComplete="one-time-code" className="text-center font-mono text-lg tracking-[0.4em]" />
                </Field>
              )}
            </div>
          )}
          {error && <Notice tone="bad" title={t("shipment.selection.failed")}>{error}</Notice>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
            {error && !challenge ? <Button onClick={begin}>{t("ui.states.error.retry")}</Button> : <Button onClick={confirm} loading={busy} disabled={!ready}>{t("shipment.selection.cta")}</Button>}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
