"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice, Panel } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import { useToast } from "@/hooks/use-toast";
import { errorText } from "@/lib/client/errors";
import { savePricing } from "@/services/managerService";
import type { RelayPointPricingPolicy } from "@/types/relayPoint";

type Draft = { baseFee: string; pricePerDay: string; gracePeriodDays: string; penaltyPerDay: string };
const toDraft = (p: RelayPointPricingPolicy | null): Draft => ({ baseFee: String(p?.baseFee ?? 0), pricePerDay: String(p?.pricePerDay ?? 0), gracePeriodDays: String(p?.gracePeriodDays ?? 0), penaltyPerDay: String(p?.penaltyPerDay ?? 0) });

/** Les frais du point : manutention, garde par jour, jours gratuits, pénalité. Jamais d'envoi automatique : un bouton, une réponse. */
export function PricingForm({ pointId, initial }: { pointId: string; initial: RelayPointPricingPolicy | null }) {
  const t = useT();
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft>(toDraft(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(toDraft(initial)), [initial]);
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const invalid = Object.values(draft).some((v) => v.trim() === "" || Number(v) < 0 || Number.isNaN(Number(v)));

  async function save() {
    setBusy(true); setError(null);
    try {
      await savePricing(pointId, {
        ...(initial ?? { pricePerKg: 0, pricePerCbm: 0, fragileSurcharge: 0, perishableSurcharge: 0, currency: "XAF" }),
        baseFee: Number(draft.baseFee), pricePerDay: Number(draft.pricePerDay), gracePeriodDays: Number(draft.gracePeriodDays), penaltyPerDay: Number(draft.penaltyPerDay),
      });
      toast({ title: t("manager.pricing.saved") });
    } catch (e) { setError(errorText(e, t("manager.pricing.failed"))); } finally { setBusy(false); }
  }

  return (
    <Panel title={t("manager.pricing.title")} description={t("manager.pricing.text")} actions={<Button onClick={save} loading={busy} disabled={invalid}>{t("common.save")}</Button>}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("manager.pricing.base")} hint={t("manager.pricing.base_hint")}><Input type="number" min={0} inputMode="numeric" value={draft.baseFee} onChange={(e) => set("baseFee", e.target.value)} /></Field>
        <Field label={t("manager.pricing.day")} hint={t("manager.pricing.day_hint")}><Input type="number" min={0} inputMode="numeric" value={draft.pricePerDay} onChange={(e) => set("pricePerDay", e.target.value)} /></Field>
        <Field label={t("manager.pricing.grace")} hint={t("manager.pricing.grace_hint")}><Input type="number" min={0} inputMode="numeric" value={draft.gracePeriodDays} onChange={(e) => set("gracePeriodDays", e.target.value)} /></Field>
        <Field label={t("manager.pricing.penalty")} hint={t("manager.pricing.penalty_hint")}><Input type="number" min={0} inputMode="numeric" value={draft.penaltyPerDay} onChange={(e) => set("penaltyPerDay", e.target.value)} /></Field>
      </div>
      {invalid && <p role="alert" className="mt-3 text-[12.5px] text-bad">{t("manager.pricing.invalid")}</p>}
      {error && <div className="mt-4"><Notice tone="bad" title={t("manager.pricing.failed")}>{error}</Notice></div>}
    </Panel>
  );
}
