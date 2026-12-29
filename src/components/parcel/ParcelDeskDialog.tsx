"use client";

import { KeyRound, MessageSquare } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CounterCodes } from "@/components/parcel/CounterCodes";
import { ParcelChat } from "@/components/parcel/ParcelChat";
import { RecipientCard } from "@/components/parcel/RecipientCard";
import { SendCodeDialog } from "@/components/parcel/SendCodeDialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/context/I18nContext";
import { cn } from "@/lib/utils";

export type DeskTab = "codes" | "messages";

/**
 * Le guichet face à un colis attendu ou stocké : l'onglet « Codes » (code de dépôt ou de sortie, masqué, avec « Envoyer au
 * livreur ») et l'onglet « Messagerie » (fils par paire, codes reçus). `parcelId` est l'identifiant du besoin (colis attendu)
 * ou du colis stocké ; la messagerie résout elle-même l'identifiant de la livraison. Au-dessus : ce que le guichet sait du destinataire.
 */
export function ParcelDeskDialog({ target, relayPointId, onClose }: { target: { parcelId: string; label: string; tab: DeskTab } | null; relayPointId: string; onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<DeskTab>("codes");
  const [sendKind, setSendKind] = useState<"DEPOSIT" | "EXIT" | null>(null);
  const [peer, setPeer] = useState<string | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => { if (target) { setTab(target.tab); setSendKind(null); setPeer(null); } }, [target]);

  const order: DeskTab[] = ["codes", "messages"];
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (i + (e.key === "ArrowRight" ? 1 : order.length - 1)) % order.length;
    setTab(order[next]);
    tabs.current[next]?.focus();
  };

  return (
    <>
      <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-[22px] font-normal">{target?.label}</DialogTitle>
            <DialogDescription>{t("parcel.desk.text")}</DialogDescription>
          </DialogHeader>
          {target && <RecipientCard parcelId={target.parcelId} onWrite={(key) => { setPeer(key); setTab("messages"); }} />}
          <div role="tablist" aria-label={target?.label} className="flex gap-1 rounded-xl border border-line bg-sunken p-1">
            {order.map((id, i) => (
              <button key={id} ref={(el) => { tabs.current[i] = el; }} role="tab" id={`desk-tab-${id}`} aria-selected={tab === id} aria-controls={`desk-panel-${id}`} tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)} onKeyDown={(e) => onKey(e, i)}
                className={cn("flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent", tab === id ? "border border-line bg-panel text-ink shadow-sm" : "text-mute hover:text-ink")}>
                {id === "codes" ? <KeyRound size={15} aria-hidden /> : <MessageSquare size={15} aria-hidden />}{t(`parcel.desk.tab_${id}`)}
              </button>
            ))}
          </div>
          {target && (
            <div role="tabpanel" id={`desk-panel-${tab}`} aria-labelledby={`desk-tab-${tab}`}>
              {tab === "codes" ? (
                <CounterCodes pointId={relayPointId} packetId={target.parcelId} onSend={(k) => setSendKind(k)} />
              ) : (
                <ParcelChat parcelId={target.parcelId} initialPeer={peer} />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {target && sendKind && (
        <SendCodeDialog open kind={sendKind} parcelId={target.parcelId} relayPointId={relayPointId} onClose={() => setSendKind(null)} onOpenThread={(key) => { setPeer(key); setTab("messages"); setSendKind(null); }} />
      )}
    </>
  );
}
