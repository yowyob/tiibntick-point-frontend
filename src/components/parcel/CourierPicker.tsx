"use client";

import { Check, RotateCw, Search, SearchX, Star, UserRound } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Notice } from "@/components/ui/layout";
import { SkeletonLines } from "@/components/ui/states";
import { Status } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { useDebounced } from "@/lib/client/use-query";
import { availabilityKey, initialsOf, isSearchTooShort, MAX_QUERY_CHARS, MIN_QUERY_CHARS, queryReadiness, type CourierHit } from "@/lib/courierSearch";
import { parcelCodeErrorKey } from "@/lib/parcelCodes";
import { cn } from "@/lib/utils";
import { searchCouriers } from "@/services/parcelCodeService";

type Phase =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "short" }
  | { kind: "done"; hits: CourierHit[] }
  | { kind: "error"; error: unknown };

/** Photo du livreur quand elle se charge, ses initiales sinon (le téléphone n'existe nulle part dans ce composant). */
function Face({ hit }: { hit: CourierHit }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-sunken text-[12px] font-medium text-mute" aria-hidden>
      {hit.photoUrl && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={hit.photoUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : initialsOf(hit.displayName) || <UserRound size={16} />}
    </span>
  );
}

function Rating({ value }: { value: number | null }) {
  const t = useT();
  if (value === null) return <span className="text-[12.5px] text-faint">{t("parcel.courier.no_rating")}</span>;
  return (
    <span className="inline-flex items-center gap-1 text-[12.5px] text-mute">
      <Star size={13} className="text-warn" aria-hidden />
      {t("parcel.courier.rating", { rating: new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(value) })}
    </span>
  );
}

/**
 * Le guichet choisit le livreur qui reprend le colis (code de sortie) PAR RECHERCHE : nom (3 caractères au moins) ou numéro complet.
 * On ne saisit jamais un identifiant technique : le résultat choisi porte l'identifiant, le guichet ne voit que le nom, la photo,
 * la disponibilité et la note (jamais le téléphone). Les cinq états d'une recherche sont distincts : rien de tapé, trop court,
 * en cours (squelette), aucun résultat (autre chose qu'une liste vide au départ), erreur avec « Réessayer ». La lecture n'est jamais rejouée toute seule.
 */
export function CourierPicker({ relayPointId, selected, onSelect, disabled }: { relayPointId: string; selected: CourierHit | null; onSelect: (c: CourierHit | null) => void; disabled?: boolean }) {
  const t = useT();
  const fieldId = useId();
  const noteId = useId();
  const [input, setInput] = useState("");
  const settled = useDebounced(input, 350);
  const [tick, setTick] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  useEffect(() => {
    const readiness = queryReadiness(settled);
    if (readiness !== "ready") { setPhase({ kind: readiness === "empty" ? "idle" : "short" }); return; }
    const controller = new AbortController();
    setPhase({ kind: "loading" });
    searchCouriers(relayPointId, settled.trim(), controller.signal).then(
      (hits) => { if (!controller.signal.aborted) setPhase({ kind: "done", hits }); },
      (error) => {
        if (controller.signal.aborted) return;
        setPhase(isSearchTooShort(error) ? { kind: "short" } : { kind: "error", error });
      },
    );
    return () => controller.abort();
  }, [settled, relayPointId, tick]);

  const live = queryReadiness(input);
  // Tant que ce qui est affiché n'est pas la réponse à ce qui est tapé, on ne montre ni l'ancien résultat ni l'ancienne erreur.
  const waiting = live === "ready" && input.trim() !== settled.trim();
  const view: Phase = live === "empty" ? { kind: "idle" } : live === "too_short" ? { kind: "short" } : waiting ? { kind: "loading" } : phase;

  return (
    <div className="space-y-3">
      {selected && (
        <div className="flex items-center gap-3 rounded-xl border border-accent/60 bg-accent-soft/60 px-3 py-2.5" data-testid="picked-courier">
          <Face hit={selected} />
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] uppercase tracking-[0.08em] text-faint">{t("parcel.courier.selected")}</p>
            <p className="truncate text-[14px] font-medium text-ink">{selected.displayName}</p>
          </div>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onSelect(null)}>{t("parcel.courier.change")}</Button>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={fieldId} className="block text-[13px] font-medium text-ink">{t("parcel.courier.search_label")}</label>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <Input id={fieldId} type="search" inputMode="search" autoComplete="off" spellCheck={false} maxLength={MAX_QUERY_CHARS} value={input} disabled={disabled}
            placeholder={t("parcel.courier.placeholder")} onChange={(e) => setInput(e.target.value)} className="pl-9" aria-describedby={noteId} aria-invalid={view.kind === "short" ? true : undefined} />
        </div>
        <p id={noteId} className={cn("text-[12.5px]", view.kind === "short" ? "text-warn" : "text-mute")} role={view.kind === "short" ? "alert" : undefined}>
          {view.kind === "short" ? t("parcel.courier.too_short", { min: MIN_QUERY_CHARS }) : t("parcel.courier.hint", { min: MIN_QUERY_CHARS })}
        </p>
      </div>

      <div aria-live="polite">
        {view.kind === "idle" && (
          <EmptyState className="py-6" icon={<Search size={18} aria-hidden />} title={t("parcel.courier.idle_title")}>{t("parcel.courier.idle_text")}</EmptyState>
        )}
        {view.kind === "loading" && <SkeletonLines lines={3} />}
        {view.kind === "error" && (
          <Notice tone="bad" title={t("parcel.courier.read_failed")} action={<Button type="button" size="sm" variant="outline" onClick={() => setTick((n) => n + 1)}><RotateCw />{t("ui.states.error.retry")}</Button>}>
            {t(parcelCodeErrorKey(view.error))}
          </Notice>
        )}
        {view.kind === "done" && view.hits.length === 0 && (
          <EmptyState className="py-6" icon={<SearchX size={18} aria-hidden />} title={t("parcel.courier.none_title", { query: settled.trim() })}
            action={<Button type="button" size="sm" variant="outline" onClick={() => setInput("")}>{t("ui.states.search.clear")}</Button>}>
            {t("parcel.courier.none_text")}
          </EmptyState>
        )}
        {view.kind === "done" && view.hits.length > 0 && (
          <fieldset className="space-y-2" disabled={disabled}>
            <legend className="mb-1 text-[12.5px] text-mute">{t("parcel.courier.results", { count: view.hits.length })}</legend>
            <ul className="grid gap-2">
              {view.hits.map((c) => (
                <li key={c.userId}>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-accent", selected?.userId === c.userId ? "border-accent/60 bg-accent-soft/60" : "border-line bg-panel hover:bg-sunken")}>
                    <input type="radio" name="next-courier" value={c.userId} checked={selected?.userId === c.userId} onChange={() => onSelect(c)} className="sr-only" />
                    <Face hit={c} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-ink">{c.displayName}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <Status value={c.availability} tone={c.availability === "AVAILABLE" ? "ok" : c.availability === "PAUSED" ? "warn" : "neutral"} label={t(availabilityKey(c.availability))} />
                        <Rating value={c.rating} />
                      </span>
                    </span>
                    {selected?.userId === c.userId && <Check size={17} className="shrink-0 text-accent-strong" aria-hidden />}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </div>
    </div>
  );
}
