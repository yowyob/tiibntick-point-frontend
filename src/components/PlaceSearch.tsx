"use client";

import { Loader2, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "@/context/I18nContext";
import { autocompletePlaces, nearbyPlaces, searchPlaces, type PlaceSuggestion } from "@/services/maps";

/**
 * Recherche d'un lieu par Yowyob Location & Maps (par le Core) : propose des lieux pendant la frappe et rend le lieu
 * choisi avec sa position. Propositions facultatives : on peut ignorer la liste et saisir l'adresse à la main.
 * Combobox accessible : flèches, Entrée, Échap.
 */
/** Un lieu sans position ne sert pas ici : on a besoin des coordonnées pour placer le point relais. */
const usable = (list: PlaceSuggestion[]) => list.filter((p) => typeof p.lat === "number" && typeof p.lon === "number");

export function PlaceSearch({
  onPick,
  near,
  className = "",
}: {
  onPick: (place: PlaceSuggestion & { lat: number; lon: number }) => void;
  near?: { lat: number; lon: number };
  className?: string;
}) {
  const t = useT();
  const listId = useId();
  const [text, setText] = useState("");
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (text.trim().length < 3) {
      setItems([]);
      setOpen(false);
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      setFailed(false);
      try {
        // Pendant la frappe : propositions (places/autocomplete). Si elles ne donnent rien, recherche complète (places/search).
        let found = usable(await autocompletePlaces(text, near));
        if (found.length === 0) found = usable(await searchPlaces(text, near));
        if (mine !== seq.current) return;
        setItems(found.slice(0, 8));
        setOpen(true);
        setActive(-1);
      } catch {
        if (mine !== seq.current) return;
        setItems([]);
        setFailed(true);
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [text, near?.lat, near?.lon]);

  /** Entrée sans choix : recherche complète tout de suite (places/search). */
  async function searchNow() {
    const mine = ++seq.current;
    setBusy(true);
    setFailed(false);
    try {
      const found = usable(await searchPlaces(text, near));
      if (mine !== seq.current) return;
      setItems(found.slice(0, 8));
      setOpen(true);
      setActive(-1);
    } catch {
      if (mine !== seq.current) return;
      setItems([]);
      setFailed(true);
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  /** Champ vide qu'on active, position connue : lieux autour (places/nearby). */
  async function showNearby() {
    if (text.trim().length > 0 || !near || typeof near.lat !== "number" || typeof near.lon !== "number") return;
    const mine = ++seq.current;
    try {
      const found = usable(await nearbyPlaces(near.lat, near.lon));
      if (mine !== seq.current) return;
      setItems(found.slice(0, 8));
      setOpen(found.length > 0);
      setActive(-1);
    } catch {
      /* la liste des lieux proches est facultative : pas d'erreur affichée */
    }
  }

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  const pick = (p: PlaceSuggestion) => {
    setOpen(false);
    setItems([]);
    setText(p.label);
    onPick(p as PlaceSuggestion & { lat: number; lon: number });
  };

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
      <input
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={t("place.search_label")}
        autoComplete="off"
        value={text}
        placeholder={t("place.search_placeholder")}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => void showNearby()}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Enter" && open && active >= 0) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === "Enter" && text.trim().length >= 2) {
            e.preventDefault();
            void searchNow();
          }
        }}
        className="w-full rounded-lg border border-line bg-panel py-2 pl-9 pr-9 text-sm text-ink placeholder:text-faint focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
      />
      {busy && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-faint" aria-hidden />}
      {open && items.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-panel py-1 shadow-lg">
          {items.map((p, i) => (
            <li key={`${p.ref ?? p.label}-${i}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(p)}
                className={`flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-sunken ${i === active ? "bg-sunken" : ""}`}
              >
                <span className="text-ink">{p.label}</span>
                {p.address && <span className="text-xs text-mute">{p.address}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed && <p className="mt-1 text-xs text-mute">{t("place.search_unavailable")}</p>}
    </div>
  );
}
