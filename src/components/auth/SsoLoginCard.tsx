"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { ssoErrorKey, ssoStartUrl } from "@/lib/ssoClient";
import { useT } from "@/context/I18nContext";

/**
 * Écran de connexion (ou de création de compte) par Yowyob One ID. Affiché à la place du formulaire de mot de passe tant que
 * le SSO est configuré : mot de passe, code de vérification et choix de l'organisation se font sur le portail.
 */
export default function SsoLoginCard({ mode = "login", next, title, subtitle }: { mode?: "login" | "create"; next?: string; title?: string; subtitle?: string }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("erreur");
    if (code) setError(code);
  }, []);

  const create = mode === "create";
  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-panel border border-line rounded-2xl shadow-sm p-8">
        <div className="text-center mb-8">
          <h1 className="font-serif text-[34px] font-normal text-ink mb-2">{title ?? (create ? t("login.create_title") : t("login.title"))}</h1>
          <p className="text-mute">{subtitle ?? (create ? t("login.create_subtitle") : t("login.subtitle"))}</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {t(ssoErrorKey(error))}
          </div>
        )}

        <a
          href={ssoStartUrl({ prompt: create ? "create" : undefined, next })}
          className="block w-full rounded-lg bg-orange-600 py-3.5 text-center font-semibold text-white transition-colors hover:bg-orange-700"
        >
          {create ? t("login.create_cta") : t("login.cta")}
        </a>

        <div className="my-6 flex items-center">
          <div className="flex-1 border-t border-gray-200" />
          <span className="px-4 text-sm text-gray-500">{create ? t("login.have_account") : t("login.no_account")}</span>
          <div className="flex-1 border-t border-gray-200" />
        </div>

        <a
          href={ssoStartUrl({ prompt: create ? undefined : "create", next })}
          className="block w-full rounded-lg border border-gray-300 py-3.5 text-center font-medium text-ink transition-colors hover:bg-gray-50"
        >
          {create ? t("login.sign_in") : t("login.sign_up")}
        </a>

        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-400">
          <Shield size={16} />
          <span>{t("login.secure")}</span>
        </div>
        <Link href="/" className="mt-4 block text-center text-sm text-gray-500 hover:underline">
          {t("common.back_home")}
        </Link>
      </div>
    </div>
  );
}
