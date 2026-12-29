"use client";

import { MessageSquare, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, SkeletonLines } from "@/components/ui/states";
import { Notice } from "@/components/ui/layout";
import { Tag } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { isParcelChatUnavailable } from "@/lib/parcelCodes";
import { getParcelParties } from "@/services/parcelCodeService";

/**
 * Ce que le guichet sait du destinataire d'un colis : a-t-il un compte TiiBnTick rattaché (alors il est dans la messagerie du colis et
 * on peut lui écrire), ou non. Le Core ne dit pas au guichet le MODE d'envoi (compte, e-mail ou téléphone, surprise, sans contact)
 * ni les coordonnées : on ne montre que ce qu'il donne, et on ne devine rien.
 */
export function RecipientCard({ parcelId, onWrite }: { parcelId: string; onWrite: (peerKey: string) => void }) {
  const t = useT();
  const parties = useQuery(() => getParcelParties(parcelId), [parcelId]);

  if (parties.data === undefined) {
    if (parties.error && isParcelChatUnavailable(parties.error)) {
      return <Notice tone="info" title={t("parcel.recipient.unavailable_title")}>{t("parcel.recipient.unavailable_text")}</Notice>;
    }
    if (parties.error) return <ErrorState error={parties.error} onRetry={parties.reload} retrying={parties.loading} />;
    return <SkeletonLines lines={2} />;
  }

  const recipient = parties.data.others.find((p) => p.role === "RECIPIENT");
  const name = recipient?.name || t("parcel.send.unnamed");
  return (
    <section aria-label={t("parcel.recipient.title")} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-sunken px-4 py-3" data-testid="recipient-card">
      <span className="grid size-9 place-items-center rounded-lg border border-line bg-panel text-mute" aria-hidden>{recipient ? <UserCheck size={16} className="text-ok" /> : <UserX size={16} />}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[11.5px] uppercase tracking-[0.08em] text-faint">
          {t("parcel.recipient.title")}
          <Tag tone={recipient ? "ok" : "neutral"} className="normal-case tracking-normal">{recipient ? t("parcel.recipient.account") : t("parcel.recipient.no_account")}</Tag>
        </p>
        <p className="mt-0.5 text-[13px] text-mute">{recipient ? t("parcel.recipient.account_text", { name }) : t("parcel.recipient.no_account_text")}</p>
      </div>
      {recipient && <Button size="sm" variant="outline" onClick={() => onWrite(recipient.key)}><MessageSquare />{t("parcel.recipient.write")}</Button>}
    </section>
  );
}
