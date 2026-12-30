"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice, Panel } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { uploadVisual, type RelayVisuals, type VisualKind } from "@/services/managerService";

const MAX = 8 * 1024 * 1024;

/** Photos de la devanture et de l'intérieur, montrées aux clients. Le dépôt est une écriture : erreur dans le bloc, rien n'est rejoué. */
export function VisualsPanel({ pointId, initial, onChanged }: { pointId: string; initial: RelayVisuals; onChanged?: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [visuals, setVisuals] = useState<RelayVisuals>(initial);
  const [busy, setBusy] = useState<VisualKind>();
  const [error, setError] = useState<string | null>(null);
  const refs = { storefront: useRef<HTMLInputElement>(null), shop: useRef<HTMLInputElement>(null) };

  async function pick(kind: VisualKind, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError(t("manager.visuals.not_image"));
    if (file.size > MAX) return setError(t("manager.visuals.too_big"));
    setBusy(kind); setError(null);
    try {
      setVisuals(await uploadVisual(pointId, kind, file));
      toast({ title: t("manager.visuals.saved") });
      onChanged?.();
    } catch (e) {
      setError(errorText(e, t("manager.visuals.failed")));
    } finally { setBusy(undefined); }
  }

  const slot = (kind: VisualKind, url: string | null | undefined) => (
    <div className="space-y-2">
      <p className="text-[13px] font-medium text-ink">{t(`manager.visuals.${kind}`)}</p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={t(`manager.visuals.${kind}_alt`)} className="h-40 w-full rounded-xl border border-line object-cover" />
      ) : (
        <div className="grid h-40 place-items-center rounded-xl border border-dashed border-line text-[13px] text-mute">{t("manager.visuals.none")}</div>
      )}
      <input ref={refs[kind]} type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(kind, e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="outline" size="sm" loading={busy === kind} onClick={() => refs[kind].current?.click()}>
        {url ? t("manager.visuals.replace") : t("manager.visuals.add")}
      </Button>
    </div>
  );

  return (
    <Panel title={t("manager.visuals.title")} description={t("manager.visuals.text")}>
      {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}
      <div className="grid gap-5 sm:grid-cols-2">
        {slot("storefront", visuals.storefrontPhotoUrl)}
        {slot("shop", visuals.shopPhotoUrl)}
      </div>
    </Panel>
  );
}
