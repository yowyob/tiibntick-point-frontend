"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice, Panel } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { MAX_PICTURES, pictureName, pictureSrc } from "@/lib/pictures";
import { removeVisual, uploadVisual, type RelayVisuals, type VisualKind } from "@/services/managerService";

const MAX = 8 * 1024 * 1024;

/** Toutes les images du point : la liste du Core, ou à défaut la devanture et l'intérieur seuls (ancienne réponse). */
export function allPictures(v: RelayVisuals): string[] {
  if (v.photoUrls) return v.photoUrls;
  return [v.storefrontPhotoUrl, v.shopPhotoUrl].filter((u): u is string => !!u);
}

/**
 * Images du point relais, montrées aux clients : devanture, intérieur et autres images, six au plus en tout (D-403).
 * Le dépôt et le retrait sont des écritures : erreur dans le bloc, rien n'est rejoué ; le retrait demande une confirmation.
 */
export function VisualsPanel({ pointId, initial, onChanged }: { pointId: string; initial: RelayVisuals; onChanged?: () => void }) {
  const t = useT();
  const { toast } = useToast();
  const [visuals, setVisuals] = useState<RelayVisuals>(initial);
  const [busy, setBusy] = useState<string>();
  const [confirming, setConfirming] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const refs = { storefront: useRef<HTMLInputElement>(null), shop: useRef<HTMLInputElement>(null), gallery: useRef<HTMLInputElement>(null) };

  const all = allPictures(visuals);
  const gallery = all.filter((u) => u !== visuals.storefrontPhotoUrl && u !== visuals.shopPhotoUrl);
  const full = all.length >= MAX_PICTURES;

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

  async function remove(url: string) {
    const name = pictureName(url);
    if (!name) return;
    setBusy(`remove:${name}`); setError(null); setConfirming(undefined);
    try {
      setVisuals(await removeVisual(pointId, name));
      toast({ title: t("manager.visuals.removed") });
      onChanged?.();
    } catch (e) {
      setError(errorText(e, t("manager.visuals.remove_failed")));
    } finally { setBusy(undefined); }
  }

  /** Le bouton de retrait : un premier clic demande confirmation, le second retire l'image. */
  const removeButton = (url: string) => {
    const name = pictureName(url) ?? url;
    return confirming === name ? (
      <div className="flex gap-2">
        <Button variant="destructive" size="sm" loading={busy === `remove:${name}`} onClick={() => void remove(url)}>{t("manager.visuals.remove")}</Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirming(undefined)}>{t("common.cancel")}</Button>
      </div>
    ) : (
      <Button variant="outline" size="sm" aria-label={t("manager.visuals.remove_label")} onClick={() => setConfirming(name)}>{t("manager.visuals.remove")}</Button>
    );
  };

  const slot = (kind: "storefront" | "shop", url: string | null | undefined) => (
    <div className="space-y-2">
      <p className="text-[13px] font-medium text-ink">{t(`manager.visuals.${kind}`)}</p>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pictureSrc(url)} alt={t(`manager.visuals.${kind}_alt`)} className="h-40 w-full rounded-xl border border-line object-cover" />
      ) : (
        <div className="grid h-40 place-items-center rounded-xl border border-dashed border-line text-[13px] text-mute">{t("manager.visuals.none")}</div>
      )}
      <input ref={refs[kind]} type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick(kind, e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" loading={busy === kind} disabled={!url && full} onClick={() => refs[kind].current?.click()}>
          {url ? t("manager.visuals.replace") : t("manager.visuals.add")}
        </Button>
        {url && removeButton(url)}
      </div>
    </div>
  );

  return (
    <Panel title={t("manager.visuals.title")} description={t("manager.visuals.text")}>
      {error && <div className="mb-3"><Notice tone="bad">{error}</Notice></div>}
      <div className="grid gap-5 sm:grid-cols-2">
        {slot("storefront", visuals.storefrontPhotoUrl)}
        {slot("shop", visuals.shopPhotoUrl)}
      </div>
      <div className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-ink">{t("manager.visuals.gallery")}</p>
          <p className="text-[12.5px] text-mute tnum" aria-live="polite">{t("manager.visuals.count", { count: all.length, max: MAX_PICTURES })}</p>
        </div>
        {gallery.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {gallery.map((url) => (
              <li key={url} className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pictureSrc(url)} alt={t("manager.visuals.gallery_alt")} loading="lazy" className="h-32 w-full rounded-xl border border-line object-cover" />
                {removeButton(url)}
              </li>
            ))}
          </ul>
        )}
        <input ref={refs.gallery} type="file" accept="image/*" className="sr-only" onChange={(e) => { void pick("gallery", e.target.files?.[0]); e.target.value = ""; }} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" loading={busy === "gallery"} disabled={full} onClick={() => refs.gallery.current?.click()}>
            {t("manager.visuals.add_gallery")}
          </Button>
          {full && <p className="text-[12.5px] text-mute">{t("manager.visuals.full")}</p>}
        </div>
      </div>
    </Panel>
  );
}
