"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth, type User } from "@/context/AuthContext";
import { homePathForUser, ssoErrorKey, ssoStartUrl } from "@/lib/ssoClient";
import { useT } from "@/context/I18nContext";

/**
 * Retour de Yowyob One ID : l'adresse YOWAUTH_REDIRECT_URI, déclarée au Kernel. Le navigateur y arrive avec `?code&state` ;
 * seule la route serveur `/api/auth/sso/callback` voit la clé de l'application et le vérificateur PKCE.
 */
export default function SsoCallbackPage() {
  const router = useRouter();
  const t = useT();
  const { login } = useAuth();
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // Le code ne sert qu'UNE fois : un seul échange, même si l'effet est rejoué (mode strict, rechargement).
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    // Le code ne reste ni dans l'historique ni dans un signet.
    window.history.replaceState(null, "", "/auth/callback");

    // Le portail peut revenir avec une erreur (RFC 6749 §4.1.2.1) au lieu d'un code.
    if (params.get("error")) {
      setErrorCode("access_denied");
      return;
    }
    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) {
      setErrorCode("invalid_state");
      return;
    }

    fetch("/api/auth/sso/callback", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ code, state }),
      cache: "no-store",
    })
      .then(async (r) => {
        const data = (await r.json().catch(() => null)) as { session?: User; next?: string | null; error?: string } | null;
        if (!r.ok || !data?.session) throw new Error(data?.error || "echec");
        login(data.session);
        router.replace(data.next || homePathForUser(data.session.userType));
      })
      .catch((e: Error) => setErrorCode(e.message || "echec"));
  }, [login, router]);

  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-panel border border-line rounded-2xl shadow-sm p-8 text-center space-y-4">
        {errorCode ? (
          <>
            <p role="alert" className="text-sm text-bad">
              {t(ssoErrorKey(errorCode))}
            </p>
            <a href={ssoStartUrl()} className="block w-full rounded-lg bg-orange-600 py-3 text-sm font-semibold text-white hover:bg-orange-700">
              {t("common.retry_login")}
            </a>
            <Link href="/" className="block text-sm text-mute hover:underline">
              {t("common.back_home")}
            </Link>
          </>
        ) : (
          <p role="status" className="flex items-center justify-center gap-2 text-mute">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("sso.finishing")}
          </p>
        )}
      </div>
    </div>
  );
}
