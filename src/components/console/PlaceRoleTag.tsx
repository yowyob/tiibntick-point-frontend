"use client";

import { Tag } from "@/components/ui/status";
import { useT } from "@/context/I18nContext";
import { placeRoles } from "@/lib/placeRole";
import type { Place } from "@/types/team";

/** « Votre rôle : Chauffeur » : le rôle de la personne connectée sur le point où sa session travaille. Rien sans réponse du Core. */
export function PlaceRoleTag({ place, className }: { place: Place | null | undefined; className?: string }) {
  const t = useT();
  const roles = placeRoles(place);
  if (roles.length === 0) return null;
  const names = roles.map((r) => t(r === "OWNER" ? "place.role.OWNER" : `team.role.${r}`)).join(", ");
  return <span data-testid="place-role"><Tag tone="ok" className={className ?? "normal-case tracking-normal"}>{t("place.role.yours", { role: names })}</Tag></span>;
}
