import type { RelayParcelEntry, RelayPointPricingPolicy } from "@/types/relayPoint";

/**
 * Colis non retirés : un colis en stock (déposé, pas remis) dépasse le délai de garde du point quand ses jours de garde
 * dépassent les jours gratuits de la politique de frais. Le délai de garde officiel d'une livraison vit côté Core
 * (annulation automatique, retour à l'expéditeur) ; ici on montre au gestionnaire où en est chaque colis par rapport à
 * SES propres jours gratuits, sans inventer d'échéance : sans politique de frais, aucun délai n'est supposé.
 */
export interface UnretrievedRow {
  parcel: RelayParcelEntry;
  /** Jours entiers depuis le dépôt (0 le jour même). */
  days: number;
  /** Jours au-delà du délai gratuit ; 0 dans le délai ; `null` quand le point n'a pas de délai défini. */
  overdueDays: number | null;
}

const DAY = 86_400_000;

export function unretrievedRows(parcels: RelayParcelEntry[], pricing: RelayPointPricingPolicy | null, now = Date.now()): UnretrievedRow[] {
  const grace = pricing && Number.isFinite(pricing.gracePeriodDays) ? pricing.gracePeriodDays : null;
  return parcels
    .filter((p) => p.status === "AT_HUB")
    .map((parcel) => {
      const days = parcel.depositedAt ? Math.max(0, Math.floor((now - Date.parse(parcel.depositedAt)) / DAY)) : 0;
      return { parcel, days, overdueDays: grace == null ? null : Math.max(0, days - grace) };
    })
    .sort((a, b) => b.days - a.days);
}

export const isOverdue = (r: UnretrievedRow) => (r.overdueDays ?? 0) > 0;
