"use client";
import { useEffect, useState } from "react";

/** Boutons « Connexion » / « Créer un compte » : de simples liens vers la route serveur qui redirige vers Yowyob One ID. */
export function ssoStartUrl(opts: { prompt?: "login" | "create"; next?: string } = {}): string {
  const q = new URLSearchParams();
  if (opts.prompt) q.set("prompt", opts.prompt);
  if (opts.next) q.set("next", opts.next);
  const s = q.toString();
  return `/api/auth/sso/start${s ? `?${s}` : ""}`;
}

type SsoStatus = { enabled: boolean | null; consoleUrl: string | null };

/** État de la connexion unifiée et adresse du portail Yowyob (espaces, organisations, agences). enabled null = pas encore connu. */
export function useSsoStatus(): SsoStatus {
  const [status, setStatus] = useState<SsoStatus>({ enabled: null, consoleUrl: null });
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/sso/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d) => alive && setStatus({ enabled: d?.enabled === true, consoleUrl: typeof d?.consoleUrl === "string" ? d.consoleUrl : null }))
      .catch(() => alive && setStatus({ enabled: false, consoleUrl: null }));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

/** true = connexion Yowyob One ID configurée, false = non configurée (connexion indisponible), null = pas encore connu. */
export function useSsoEnabled(): boolean | null {
  return useSsoStatus().enabled;
}

/** Message de l'erreur renvoyée par le serveur (code SSO) ou par le portail. */
export function ssoErrorKey(code: string | null | undefined): string {
  switch (code) {
    case "login_expired":
    case "invalid_state":
      return "sso.error.expired";
    case "invalid_grant":
      return "sso.error.code_used";
    case "access_denied":
      return "sso.error.denied";
    case "sso-indisponible":
    case "sso_indisponible":
      return "sso.error.unavailable";
    case "invalid_client":
    case "invalid_request":
      return "sso.error.not_declared";
    default:
      return "sso.error.default";
  }
}

export function ssoErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case "login_expired":
    case "invalid_state":
      return "La connexion a expiré ou a été interrompue. Recommencez.";
    case "invalid_grant":
      return "Ce code de connexion a déjà été utilisé ou a expiré. Recommencez.";
    case "access_denied":
      return "La connexion a été refusée sur Yowyob One ID.";
    case "sso-indisponible":
    case "sso_indisponible":
      return "La connexion Yowyob n'est pas disponible pour le moment.";
    case "invalid_client":
    case "invalid_request":
      return "Cette application n'est pas correctement déclarée auprès de Yowyob. Contactez son éditeur.";
    default:
      return "La connexion n'a pas pu aboutir. Réessayez dans un instant.";
  }
}

/**
 * Où envoyer une session fraîchement ouverte. POINT n'a qu'un espace : celui du gestionnaire de point relais (un compte sans
 * point relais y trouve l'invitation à candidater). Ce n'est plus le /admin, /livreur ou /client repris du Go.
 */
export function homePathForUser(_userType?: string): string {
  return "/rp-manager";
}

/** URL de « Changer de compte » : One ID redemande la connexion et propose les comptes déjà utilisés sur l'appareil. */
export const SWITCH_ACCOUNT_URL = "/api/auth/sso/start?prompt=login&next=%2Frp-manager";
