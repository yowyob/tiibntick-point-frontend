"use client";

import { MessageSquare, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CodeBubble } from "@/components/parcel/CodeBubble";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/layout";
import { AsyncBlock, ErrorState, SkeletonLines } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useI18n, useT } from "@/context/I18nContext";
import { useQuery } from "@/lib/client/use-query";
import { isMine, isParcelChatUnavailable, mergeParcelMessages, partyRoleKey, wasContentMasked, type ParcelMessage, type ParcelParty } from "@/lib/parcelCodes";
import { cn } from "@/lib/utils";
import { getParcelParties, listParcelMessages, openParcelStream, postParcelMessage } from "@/services/parcelCodeService";

const POLL_MS = 15_000;

/**
 * La messagerie du colis (chat commun, contexte PARCEL) : un fil par paire, avec le livreur, l'expéditeur, le destinataire.
 * Les messages CODE n'affichent jamais le code (bulle « Afficher le code »). En direct par SSE ; si le flux tombe, relecture toutes les 15 s.
 */
export function ParcelChat({ parcelId, initialPeer }: { parcelId: string; initialPeer?: string | null }) {
  const t = useT();
  const parties = useQuery(() => getParcelParties(parcelId), [parcelId]);
  const [peerKey, setPeerKey] = useState<string | null>(initialPeer ?? null);
  useEffect(() => { if (initialPeer) setPeerKey(initialPeer); }, [initialPeer]);

  if (parties.error && isParcelChatUnavailable(parties.error) && parties.data === undefined) {
    return <EmptyState title={t("parcel.chat.unavailable_title")}>{t("parcel.chat.unavailable_text")}</EmptyState>;
  }

  return (
    <AsyncBlock query={parties} skeleton={<SkeletonLines lines={3} />}>
      {(p) => {
        if (p.others.length === 0) return <EmptyState icon={<MessageSquare size={20} aria-hidden />} title={t("parcel.chat.nobody_title")}>{t("parcel.chat.nobody_text")}</EmptyState>;
        const peer = p.others.find((o) => o.key === peerKey) ?? (p.others.length === 1 ? p.others[0] : null);
        return (
          <div className="space-y-3">
            <div role="group" aria-label={t("parcel.chat.people")} className="flex flex-wrap gap-2">
              {p.others.map((o) => (
                <button key={o.key} type="button" aria-pressed={peer?.key === o.key} onClick={() => setPeerKey(o.key)}
                  className={cn("rounded-lg border px-3 py-1.5 text-left text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent", peer?.key === o.key ? "border-accent/60 bg-accent-soft/60 text-ink" : "border-line text-mute hover:border-faint/50")}>
                  <span className="block font-medium text-ink">{o.name || t("parcel.send.unnamed")}</span>
                  <span className="block text-[11.5px] uppercase tracking-[0.08em] text-faint">{t(partyRoleKey(o.role))}</span>
                </button>
              ))}
            </div>
            {peer ? <Thread key={peer.key} deliveryId={p.deliveryId} peer={peer} /> : <p className="text-[13px] text-mute">{t("parcel.chat.pick")}</p>}
          </div>
        );
      }}
    </AsyncBlock>
  );
}

function Thread({ deliveryId, peer }: { deliveryId: string; peer: ParcelParty }) {
  const t = useT();
  const { language } = useI18n();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ParcelMessage[]>([]);
  const [live, setLive] = useState(false);
  const initial = useQuery(() => listParcelMessages(deliveryId, peer.key), [deliveryId, peer.key]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  // Le Core a masqué un code à 6 chiffres tapé dans le texte : l'auteur en est prévenu (le message, lui, est bien parti).
  const [masked, setMasked] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (initial.data) setMessages((cur) => mergeParcelMessages(cur, initial.data!)); }, [initial.data]);

  // En direct ; si le flux tombe, on relit toutes les 15 s plutôt que de laisser le fil figé.
  useEffect(() => {
    const stop = openParcelStream(deliveryId, peer.key, (m) => setMessages((cur) => mergeParcelMessages(cur, [m])), (s) => setLive(s === "open"));
    return stop;
  }, [deliveryId, peer.key]);
  const reloadRef = useRef(initial.reload);
  reloadRef.current = initial.reload;
  useEffect(() => {
    if (live) return;
    const id = setInterval(() => reloadRef.current(), POLL_MS);
    return () => clearInterval(id);
  }, [live]);

  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [messages.length]);

  const send = useCallback(async () => {
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    setSendError(null);
    setMasked(false);
    try {
      const sent = await postParcelMessage(deliveryId, peer.key, content);
      setMessages((cur) => mergeParcelMessages(cur, [sent]));
      setDraft("");
      setMasked(wasContentMasked(sent));
    } catch (err) {
      // Le texte reste dans le champ ; un second envoi est un choix de la personne.
      const status = (err as { response?: { status?: number } })?.response?.status;
      setSendError(status === 403 ? t("parcel.chat.err_forbidden") : status === 409 ? t("parcel.chat.err_closed") : status === 429 ? t("parcel.chat.err_rate") : status === 400 ? t("parcel.chat.err_invalid") : t("parcel.chat.err_generic"));
    } finally {
      setBusy(false);
    }
  }, [draft, busy, deliveryId, peer.key, t]);

  const fmt = (iso: string) => new Date(iso).toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-3">
      <div role="log" aria-live="polite" aria-label={t("parcel.chat.thread", { name: peer.name || t("parcel.send.unnamed") })} className="max-h-[320px] min-h-[160px] space-y-2 overflow-y-auto rounded-xl border border-line bg-sunken p-3">
        {initial.error && messages.length === 0 ? (
          <ErrorState error={initial.error} onRetry={initial.reload} retrying={initial.loading} />
        ) : initial.loading && messages.length === 0 ? (
          <SkeletonLines lines={3} />
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-mute">{t("parcel.chat.empty")}</p>
        ) : (
          messages.map((m) => {
            if (m.kind === "SYSTEM") return <p key={m.id} className="text-center text-[12.5px] text-mute">{m.content}<time className="ml-2 text-faint" dateTime={m.createdAt}>{fmt(m.createdAt)}</time></p>;
            const theirs = !isMine(m, peer, user?.id);
            return (
              <div key={m.id} className={cn("flex", theirs ? "justify-start" : "justify-end")}>
                <div className={cn("max-w-[85%] rounded-xl border px-3 py-2 text-[13.5px]", theirs ? "border-line bg-panel text-ink" : "border-accent/30 bg-accent-soft/60 text-ink")}>
                  {m.kind === "CODE" ? <CodeBubble messageId={m.id} /> : <p className="whitespace-pre-wrap break-words">{m.removed ? t("parcel.chat.removed") : m.content}</p>}
                  <time className="mt-1 block text-[11px] text-faint" dateTime={m.createdAt}>{fmt(m.createdAt)}</time>
                </div>
              </div>
            );
          })
        )}
        <div ref={end} />
      </div>
      {initial.error !== undefined && messages.length > 0 && <Notice tone="warn" title={t("ui.states.error.stale")} action={<Button size="sm" variant="outline" onClick={initial.reload}>{t("ui.states.error.retry")}</Button>} />}
      {masked && (
        <Notice tone="warn" title={t("parcel.chat.masked_title")} action={<Button type="button" size="sm" variant="ghost" onClick={() => setMasked(false)}>{t("parcel.chat.masked_dismiss")}</Button>}>
          {t("parcel.chat.masked_text", { action: t("parcel.codes.send"), tab: t("parcel.desk.tab_codes") })}
        </Notice>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="space-y-2">
        <label htmlFor={`msg-${peer.key}`} className="sr-only">{t("parcel.chat.write")}</label>
        <Textarea id={`msg-${peer.key}`} value={draft} maxLength={2000} rows={2} placeholder={t("parcel.chat.write")} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} aria-invalid={sendError ? true : undefined} />
        {sendError && <p role="alert" className="text-[12.5px] text-bad">{sendError}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-faint">{live ? t("parcel.chat.live") : t("parcel.chat.polling")}</span>
          <Button type="submit" size="sm" loading={busy} disabled={!draft.trim()}><Send />{t("parcel.chat.send")}</Button>
        </div>
      </form>
    </div>
  );
}
