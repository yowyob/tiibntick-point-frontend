"use client";

import { useEffect, useState } from "react";
import SsoLoginCard from "@/components/auth/SsoLoginCard";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useT } from "@/context/I18nContext";
import { useSsoEnabled } from "@/lib/ssoClient";

/**
 * Connexion : Yowyob One ID uniquement (mot de passe, code de vérification et choix de l'organisation se font sur le portail).
 * `?creer=1` ouvre la création de compte ; `?next=/chemin` dit où revenir (un chemin de cette application).
 */
export default function LoginPage() {
  const t = useT();
  const sso = useSsoEnabled();
  const [create, setCreate] = useState(false);
  const [next, setNext] = useState<string | undefined>();

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setCreate(q.get("creer") === "1");
    const asked = q.get("next");
    setNext(asked && asked.startsWith("/") && !asked.startsWith("//") ? asked : "/rp-manager");
  }, []);

  if (sso === false) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f0e6] p-4">
        <p role="alert" className="max-w-md rounded-2xl bg-white p-8 text-center text-sm text-gray-600 shadow-sm">
          {t("login.unavailable")}
        </p>
      </div>
    );
  }
  return (
    <>
      <div className="absolute right-4 top-4">
        <LanguageSwitcher />
      </div>
      <SsoLoginCard mode={create ? "create" : "login"} next={next} />
    </>
  );
}
