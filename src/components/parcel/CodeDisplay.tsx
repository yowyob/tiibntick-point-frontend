"use client";

import { Check, Copy, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/context/I18nContext";
import { groupCode } from "@/lib/parcelCodes";
import { cn } from "@/lib/utils";

/** Copie dans le presse-papiers ; l'état « copié » dure 2 s. Le code n'est écrit nulle part ailleurs. */
export function useCopy(): { state: "idle" | "done" | "failed"; copy: (text: string) => void } {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = (text: string) => {
    const done = (s: "done" | "failed") => {
      setState(s);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("idle"), 2000);
    };
    if (!navigator.clipboard?.writeText) return done("failed");
    navigator.clipboard.writeText(text).then(() => done("done"), () => done("failed"));
  };
  return { state, copy };
}

/**
 * Un code à 6 chiffres : en gros, lisible à voix haute (« 123 456 »), avec « Copier » et « Masquer ». Le compte à rebours dit
 * quand il se masque tout seul. Rien n'est écrit dans un journal ni dans le stockage de l'appareil.
 */
export function CodeDisplay({ code, secondsLeft, onHide, label }: { code: string; secondsLeft: number; onHide: () => void; label: string }) {
  const t = useT();
  const { state, copy } = useCopy();
  return (
    <div className="space-y-3">
      <p data-testid="revealed-code" aria-label={label} className="select-all rounded-xl border border-line bg-sunken px-4 py-3 text-center font-mono text-[32px] font-medium tracking-[0.18em] text-ink">{groupCode(code)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => copy(code)}>{state === "done" ? <Check /> : <Copy />}{t("parcel.code.copy")}</Button>
        <Button size="sm" variant="ghost" onClick={onHide}><EyeOff />{t("parcel.code.hide")}</Button>
        <span className={cn("ml-auto text-[12.5px] text-mute")}>{t("parcel.code.auto_hide", { seconds: secondsLeft })}</span>
      </div>
      <p role="status" className="min-h-[1.1em] text-[12.5px] text-mute">{state === "done" ? t("parcel.code.copied") : state === "failed" ? t("parcel.code.copy_failed") : ""}</p>
    </div>
  );
}

/** Le code tel qu'il est avant d'être lu : jamais le vrai nombre dans la page. */
export function MaskedCode() {
  const t = useT();
  return <p aria-label={t("parcel.code.masked")} className="rounded-xl border border-dashed border-line bg-sunken px-4 py-3 text-center font-mono text-[32px] tracking-[0.3em] text-faint">••• •••</p>;
}
