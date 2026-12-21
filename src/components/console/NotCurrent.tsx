"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/layout";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { switchToPoint } from "@/services/managerService";
import type { RelayPoint } from "@/types/relayPoint";

export const needsCurrent = (e: unknown) => (e as { response?: { data?: { code?: string } } })?.response?.data?.code === "NOT_CURRENT_POINT";

/** Les lectures « du point courant » (colis attendus, horaires) suivent l'antenne du jeton : pour un autre point, on le dit et on propose d'y passer. */
export function NotCurrent({ point, onSwitched }: { point: RelayPoint; onSwitched: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    try { await switchToPoint(point, user?.tenantId); onSwitched(); } catch { setError(t("manager.switch.failed")); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3 p-5">
      <Notice tone="info" title={t("manager.switch.title")} action={point.kernelAgencyId ? <Button size="sm" onClick={go} loading={busy}>{t("manager.switch.cta", { name: point.name })}</Button> : undefined}>
        {point.kernelAgencyId ? t("manager.switch.text") : t("manager.switch.unavailable")}
      </Notice>
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

