"use client";

import { MessageSquare, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CourierPicker } from "@/components/parcel/CourierPicker";
import { CheckRow } from "@/components/ui/field";
import { EmptyState, Notice } from "@/components/ui/layout";
import { AsyncBlock, SkeletonLines } from "@/components/ui/states";
import { useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import type { CourierHit } from "@/lib/courierSearch";
import { couriersOf, parcelCodeErrorKey } from "@/lib/parcelCodes";
import { cn } from "@/lib/utils";
import { getParcelParties, sendParcelCode } from "@/services/parcelCodeService";

/**
 * « Envoyer au livreur » : le code part dans la messagerie du colis, jamais en clair dans une liste. Envoyer un code à distance
 * l'expose : l'avertissement s'affiche d'abord et le guichet le confirme (le Core refuse l'envoi sinon, 409).
 * Code de DÉPÔT : le livreur se choisit dans la liste des personnes du colis (seul son livreur est accepté).
 * Code de SORTIE : le livreur qui reprend le colis n'est pas encore lié au colis, le guichet le CHERCHE (nom ou numéro complet, voir
 * CourierPicker). Dans les deux cas, jamais un identifiant saisi à la main.
 */
export function SendCodeDialog({ open, kind, parcelId, relayPointId, onClose, onOpenThread }: { open: boolean; kind: "DEPOSIT" | "EXIT"; parcelId: string; relayPointId: string; onClose: () => void; onOpenThread: (peerKey: string) => void }) {
  const t = useT();
  const parties = useQuery(() => getParcelParties(parcelId), [parcelId, open], {});
  const [target, setTarget] = useState<string>("");
  const [picked, setPicked] = useState<CourierHit | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const exit = kind === "EXIT";
  const chosen = exit ? picked?.userId ?? "" : target;
  useEffect(() => { if (open) { setTarget(""); setPicked(null); setAck(false); setError(null); setSentTo(null); } }, [open, parcelId, kind]);

  // La conversation n'existe qu'avec une personne du colis : un livreur suivant pas encore lié au colis n'en a pas (rien à ouvrir).
  const canOpenThread = !!sentTo && (parties.data?.others.some((o) => o.key === sentTo) ?? false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !chosen || !ack) return;
    setBusy(true);
    setError(null);
    try {
      // L'ID du colis ici est celui du besoin ou de la livraison : le Core accepte les deux (parties).
      const sent = await sendParcelCode(parcelId, { kind, toUserId: chosen, relayPointId, remoteAcknowledged: true });
      setSentTo(sent.with || chosen);
    } catch (err) {
      // Erreur dans la fenêtre, choix gardés, rien n'est renvoyé tout seul.
      setError(t(parcelCodeErrorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={send} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-[22px] font-normal"><MessageSquare size={19} className="text-accent-strong" aria-hidden />{kind === "EXIT" ? t("parcel.send.title_exit") : t("parcel.send.title_deposit")}</DialogTitle>
            <DialogDescription>{kind === "EXIT" ? t("parcel.send.text_exit") : t("parcel.send.text_deposit")}</DialogDescription>
          </DialogHeader>

          {sentTo ? (
            <Notice tone="ok" title={t("parcel.send.done_title")}>{exit && picked ? t("parcel.send.done_text_exit", { name: picked.displayName }) : t("parcel.send.done_text")}</Notice>
          ) : (
            <>
              <div role="alert" className="flex items-start gap-3 rounded-xl border border-warn/30 bg-warn/[0.06] px-4 py-3 text-[13.5px]">
                <ShieldAlert size={17} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                <p className="text-ink">{t("parcel.send.warning")}</p>
              </div>

              {exit ? (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-[13px] font-medium text-ink">{t("parcel.send.to_next")}</legend>
                  <CourierPicker relayPointId={relayPointId} selected={picked} onSelect={setPicked} disabled={busy} />
                </fieldset>
              ) : (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-[13px] font-medium text-ink">{t("parcel.send.to")}</legend>
                <AsyncBlock query={parties} skeleton={<SkeletonLines lines={2} />}>
                  {(p) => {
                    const couriers = couriersOf(p);
                    if (couriers.length === 0) return <EmptyState title={t("parcel.send.no_courier_title")}>{t("parcel.send.no_courier_text")}</EmptyState>;
                    return (
                      <ul className="grid gap-2">
                        {couriers.map((c) => (
                          <li key={c.key}>
                            <label className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-accent", target === c.key ? "border-accent/60 bg-accent-soft/60" : "border-line bg-panel hover:bg-sunken")}>
                              <input type="radio" name="code-target" value={c.key} checked={target === c.key} onChange={() => setTarget(c.key)} className="size-4 accent-[var(--accent-strong)]" />
                              <span className="min-w-0 text-[13.5px] text-ink">{c.name || t("parcel.send.unnamed")}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    );
                  }}
                </AsyncBlock>
              </fieldset>
              )}

              <CheckRow checked={ack} onChange={setAck}>{t("parcel.send.confirm")}</CheckRow>
              {error && <Notice tone="bad" title={t("parcel.send.failed")}>{error}</Notice>}
            </>
          )}

          <DialogFooter>
            {sentTo ? (
              <>
                <Button type="button" variant="ghost" onClick={onClose}>{t("common.close")}</Button>
                {canOpenThread && <Button type="button" onClick={() => onOpenThread(sentTo)}><MessageSquare />{t("parcel.send.open_thread")}</Button>}
              </>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
                <Button type="submit" loading={busy} disabled={!chosen || !ack}>{t("parcel.send.cta")}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
