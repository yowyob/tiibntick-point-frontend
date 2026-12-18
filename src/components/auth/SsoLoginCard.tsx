"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { ssoErrorMessage, ssoStartUrl } from "@/lib/ssoClient";

/**
 * Écran de connexion (ou de création de compte) par Yowyob One ID. Affiché à la place du formulaire de mot de passe tant que
 * le SSO est configuré : mot de passe, code de vérification et choix de l'organisation se font sur le portail.
 */
export default function SsoLoginCard({ mode = "login", next, title, subtitle }: { mode?: "login" | "create"; next?: string; title?: string; subtitle?: string }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("erreur");
    if (code) setError(code);
  }, []);

  const create = mode === "create";
  return (
    <div className="min-h-screen bg-[#f5f0e6] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[#1e2a4a] mb-2">{title ?? (create ? "Créer un compte" : "Connexion")}</h1>
          <p className="text-[#5a6b8a]">{subtitle ?? (create ? "Votre compte Yowyob One ID ouvre tous les espaces TiiBnTick" : "Accédez à votre espace de gestion")}</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {ssoErrorMessage(error)}
          </div>
        )}

        <a
          href={ssoStartUrl({ prompt: create ? "create" : undefined, next })}
          className="block w-full rounded-lg bg-orange-600 py-3.5 text-center font-semibold text-white transition-colors hover:bg-orange-700"
        >
          {create ? "Créer mon compte Yowyob" : "Se connecter avec Yowyob"}
        </a>

        <div className="my-6 flex items-center">
          <div className="flex-1 border-t border-gray-200" />
          <span className="px-4 text-sm text-gray-500">{create ? "Déjà un compte ?" : "Pas encore de compte ?"}</span>
          <div className="flex-1 border-t border-gray-200" />
        </div>

        <a
          href={ssoStartUrl({ prompt: create ? undefined : "create", next })}
          className="block w-full rounded-lg border border-gray-300 py-3.5 text-center font-medium text-[#1e2a4a] transition-colors hover:bg-gray-50"
        >
          {create ? "Se connecter" : "Créer un compte"}
        </a>

        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-400">
          <Shield size={16} />
          <span>Connexion sécurisée par Yowyob One ID</span>
        </div>
        <Link href="/" className="mt-4 block text-center text-sm text-gray-500 hover:underline">
          Retour à l&apos;accueil
        </Link>
      </div>
    </div>
  );
}
