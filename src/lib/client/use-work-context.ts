"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { resolveWorkContext, type ContextOrganization, type WorkContext } from "@/lib/workContext";

type State = { contexts?: ContextOrganization[]; failed: boolean };

// Les noms ne changent qu'avec le compte : une lecture par personne, partagée par tous les écrans montés.
const cache = new Map<string, ContextOrganization[]>();
const inFlight = new Map<string, Promise<ContextOrganization[]>>();

async function read(userId: string, force: boolean): Promise<ContextOrganization[]> {
  if (!force) {
    const hit = cache.get(userId);
    if (hit) return hit;
    const pending = inFlight.get(userId);
    if (pending) return pending;
  }
  const request = (async () => {
    const token = await freshAccessToken();
    if (!token) throw new Error("sans_session");
    const res = await fetch("/api/auth/sso/contexts", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { contexts?: ContextOrganization[] };
    const contexts = Array.isArray(body.contexts) ? body.contexts : [];
    cache.set(userId, contexts);
    return contexts;
  })().finally(() => inFlight.delete(userId));
  inFlight.set(userId, request);
  return request;
}

/** Oublie les noms lus (déconnexion, tests). */
export function forgetWorkContextNames() {
  cache.clear();
  inFlight.clear();
}

/**
 * L'organisation et l'agence de la session en cours, avec leurs noms. Se met à jour dès que la session change
 * (« Changer d'organisation » renouvelle le jeton) et quand l'onglet redevient visible : on a pu créer une organisation
 * ou une agence sur le portail Yowyob entre-temps.
 */
export function useWorkContext(): WorkContext & { loading: boolean; failed: boolean; sso: boolean } {
  const { user } = useAuth();
  const userId = user?.id;
  const sso = user?.via === "sso";
  const organizationId = user?.organizationId ?? null;
  const agencyId = user?.agencyId ?? null;
  const [state, setState] = useState<State>(() => ({ contexts: userId ? cache.get(userId) : undefined, failed: false }));

  useEffect(() => {
    if (!userId || !sso) return;
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    // Le portail Yowyob peut répondre lentement ou échouer une fois : on réessaie quelques fois avant de n'afficher qu'un
    // début d'identifiant, plutôt que de laisser un nom manquant jusqu'au prochain retour sur l'onglet.
    const run = (force: boolean) => {
      read(userId, force).then(
        (contexts) => { attempts = 0; if (alive) setState({ contexts, failed: false }); },
        () => {
          if (!alive) return;
          setState((s) => ({ ...s, failed: true }));
          if (attempts++ < 3) retry = setTimeout(() => run(true), 3000 * attempts);
        },
      );
    };
    // Une organisation ou une agence absente de la liste connue (créée depuis) : on relit tout de suite.
    const known = cache.get(userId);
    const stale = !!known && ((organizationId && !known.some((c) => c.organizationId === organizationId)) || (agencyId && !known.some((c) => c.agencies.some((a) => a.agencyId === agencyId))));
    run(!!stale);
    const onVisible = () => { if (document.visibilityState === "visible") run(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; clearTimeout(retry); document.removeEventListener("visibilitychange", onVisible); };
  }, [userId, sso, organizationId, agencyId]);

  const resolved = resolveWorkContext(state.contexts, { organizationId, agencyId });
  return { ...resolved, loading: sso && !state.contexts && !state.failed, failed: state.failed, sso };
}
