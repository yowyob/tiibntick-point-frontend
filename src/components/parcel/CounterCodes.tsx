"use client";

import { Eye, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { CodeDisplay, MaskedCode } from "@/components/parcel/CodeDisplay";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useReveal } from "@/lib/client/use-reveal";
import { applicableCode, parcelCodeErrorKey, REVEAL_MS } from "@/lib/parcelCodes";
import { revealHandoverCodes } from "@/services/parcelCodeService";

/**
 * Les codes que détient le guichet pour un colis : le code de DÉPÔT (colis en route vers ce point : le livreur qui le dépose le tape)
 * ou le code de SORTIE (colis stocké ici, pas à destination : le livreur suivant le tape). Masqué par défaut ; lu au clic, jamais
 * gardé. Le guichet le dicte au livreur ou le lui envoie dans la messagerie du colis.
 */
export function CounterCodes({ pointId, packetId, onSend }: { pointId: string; packetId: string; onSend: (kind: "DEPOSIT" | "EXIT") => void }) {
  const t = useT();
  const codes = useReveal(() => revealHandoverCodes(pointId, packetId), REVEAL_MS);
  // Seul le GENRE de code (dépôt ou sortie) est retenu après le masquage, pour proposer l'envoi ; jamais le nombre.
  const [kind, setKind] = useState<"DEPOSIT" | "EXIT" | null>(null);
  const current = codes.value ? applicableCode(codes.value) : null;
  useEffect(() => { if (current) setKind(current.kind); }, [current?.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setKind(null); }, [pointId, packetId]);

  const title = kind === "EXIT" ? t("parcel.codes.exit_title") : kind === "DEPOSIT" ? t("parcel.codes.deposit_title") : t("parcel.codes.title");
  const help = kind === "EXIT" ? t("parcel.codes.exit_help") : kind === "DEPOSIT" ? t("parcel.codes.deposit_help") : t("parcel.codes.help");

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-[14.5px] font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 text-[13px] text-mute">{help}</p>
      </div>

      {codes.phase === "error" && (
        <Notice tone="bad" title={t("parcel.codes.read_failed")} action={<Button size="sm" variant="outline" onClick={codes.reveal}>{t("ui.states.error.retry")}</Button>}>
          {t(parcelCodeErrorKey(codes.error))}
        </Notice>
      )}

      {codes.phase === "shown" && codes.value && !current && (
        <Notice tone="info" title={t("parcel.codes.none_title")}>{t("parcel.codes.none_text")}</Notice>
      )}

      {current ? (
        <>
        {codes.value?.issuedNow && <p className="mb-2 text-[12.5px] text-info" role="status" data-testid="code-issued-now">{t("parcel.codes.issued_now")}</p>}
        <CodeDisplay code={current.code} secondsLeft={codes.secondsLeft} onHide={codes.hide} label={current.kind === "EXIT" ? t("parcel.codes.exit_title") : t("parcel.codes.deposit_title")} />
        </>
      ) : (
        <>
          <MaskedCode />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={codes.reveal} loading={codes.phase === "loading"}><Eye />{t("parcel.code.show")}</Button>
            <span className="text-[12.5px] text-mute">{t("parcel.code.hint", { seconds: REVEAL_MS / 1000 })}</span>
          </div>
        </>
      )}

      <div className="border-t border-hair pt-3">
        <Button variant="outline" disabled={!kind} onClick={() => { if (!kind) return; codes.hide(); onSend(kind); }}><Send />{t("parcel.codes.send")}</Button>
        <p className="mt-1.5 text-[12.5px] text-mute">{kind ? t("parcel.codes.send_help") : t("parcel.codes.send_locked")}</p>
      </div>
    </div>
  );
}
