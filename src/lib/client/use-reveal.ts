"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RevealPhase = "idle" | "loading" | "shown" | "error";

export type Reveal<T> = {
  phase: RevealPhase;
  /** La valeur lue : présente seulement pendant l'affichage, jamais gardée au-delà. */
  value: T | null;
  error: unknown;
  /** Lit la valeur (un seul appel à la fois : un second clic pendant la lecture est ignoré, rien n'est rejoué). */
  reveal: () => void;
  /** Masque tout de suite et oublie la valeur. */
  hide: () => void;
  /** Secondes avant le masquage automatique (0 hors affichage). */
  secondsLeft: number;
};

/**
 * Lecture d'une valeur sensible (un code de remise) : masquée par défaut, lue au clic, re-masquée au bout de `ms`, quand
 * l'onglet passe en arrière-plan ou que l'écran se ferme. La valeur ne vit que dans cet état : ni cache, ni stockage, ni journal.
 */
export function useReveal<T>(fetcher: () => Promise<T>, ms = 20_000): Reveal<T> {
  const [phase, setPhase] = useState<RevealPhase>("idle");
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const busy = useRef(false);
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const generation = useRef(0);

  const stopTimer = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };

  const hide = useCallback(() => {
    generation.current++;
    stopTimer();
    setValue(null);
    setSecondsLeft(0);
    setPhase((p) => (p === "shown" || p === "loading" ? "idle" : p));
    busy.current = false;
  }, []);

  const reveal = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const mine = ++generation.current;
    setPhase("loading");
    setError(undefined);
    latest.current().then(
      (v) => {
        if (!alive.current || mine !== generation.current) return;
        busy.current = false;
        setValue(v);
        setPhase("shown");
        const end = Date.now() + ms;
        setSecondsLeft(Math.ceil(ms / 1000));
        stopTimer();
        timer.current = setInterval(() => {
          const left = Math.ceil((end - Date.now()) / 1000);
          if (left <= 0) hide();
          else setSecondsLeft(left);
        }, 250);
      },
      (e) => {
        if (!alive.current || mine !== generation.current) return;
        busy.current = false;
        setError(e);
        setPhase("error");
      },
    );
  }, [ms, hide]);

  useEffect(() => {
    alive.current = true;
    const onVisibility = () => { if (document.visibilityState === "hidden") hide(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive.current = false;
      generation.current++;
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hide]);

  return { phase, value, error, reveal, hide, secondsLeft };
}
