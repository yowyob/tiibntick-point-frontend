"use client";

import { CheckCircle2, Eye, Lock } from "lucide-react";
import { CodeDisplay } from "@/components/parcel/CodeDisplay";
import { Button } from "@/components/ui/button";
import { useT } from "@/context/I18nContext";
import { useReveal } from "@/lib/client/use-reveal";
import { parcelCodeErrorKey, REVEAL_MS } from "@/lib/parcelCodes";
import { revealParcelCode } from "@/services/parcelCodeService";

/**
 * Un message CODE : jamais le nombre dans la liste. « Afficher le code » le lit (no-store), il se re-masque après quelques
 * secondes ; une fois l'étape terminée, le Core ne le donne plus : « Étape terminée, code masqué ». Le guichet peut ainsi révéler le
 * code de livraison que le destinataire lui a transféré, pour le taper à la remise.
 */
export function CodeBubble({ messageId }: { messageId: string }) {
  const t = useT();
  const reveal = useReveal(() => revealParcelCode(messageId), REVEAL_MS);
  const revealed = reveal.value;

  if (revealed?.state === "DONE" || (revealed && !revealed.code)) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-mute" role="status">
        <CheckCircle2 size={16} className="text-ok" aria-hidden />
        {t("parcel.bubble.done")}
        <Button size="sm" variant="ghost" onClick={reveal.hide}>{t("parcel.code.hide")}</Button>
      </div>
    );
  }
  if (revealed?.code) {
    return <CodeDisplay code={revealed.code} secondsLeft={reveal.secondsLeft} onHide={reveal.hide} label={t(`parcel.kind.${revealed.kind.toLowerCase()}`)} />;
  }
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-[13.5px] font-medium text-ink"><Lock size={15} className="text-faint" aria-hidden />{t("parcel.bubble.title")}<span className="font-mono tracking-[0.2em] text-faint" aria-hidden>••• •••</span></p>
      <Button size="sm" variant="outline" onClick={reveal.reveal} loading={reveal.phase === "loading"}><Eye />{t("parcel.code.show")}</Button>
      {reveal.phase === "error" && <p role="alert" className="text-[12.5px] text-bad">{t(parcelCodeErrorKey(reveal.error))}</p>}
    </div>
  );
}
