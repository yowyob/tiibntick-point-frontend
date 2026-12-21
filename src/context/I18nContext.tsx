"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import axios from "@/lib/axios";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGES, LANGUAGE_COOKIE, LANGUAGE_COOKIE_MAX_AGE, toLanguage, type Language } from "@/i18n/config";
import { createTranslator, type Catalog, type Translator } from "@/i18n/translate";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const CATALOGS: Record<Language, Catalog> = { fr, en };

type I18nValue = {
  language: Language;
  languages: readonly Language[];
  t: Translator;
  /** Change tout de suite (sans recharger) ; mémorisé dans un cookie et, connecté, sur le compte. */
  setLanguage: (language: Language) => void;
};

const I18nContext = createContext<I18nValue | null>(null);

const reported = new Set<string>();
function reportMissing(key: string) {
  if (process.env.NODE_ENV !== "production" && !reported.has(key)) {
    reported.add(key);
    console.warn(`[i18n] traduction manquante : ${key}`);
  }
}

function writeCookie(language: Language) {
  try {
    document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=${LANGUAGE_COOKIE_MAX_AGE}; samesite=lax`;
  } catch {
    /* cookies bloqués : le choix tient pour cette session */
  }
}

export function I18nProvider({ initialLanguage, children }: { initialLanguage: Language; children: React.ReactNode }) {
  const { user } = useAuth();
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const languageRef = useRef(language);
  languageRef.current = language;
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = language;
    writeCookie(language);
  }, [language]);

  // Connexion : la langue du compte l'emporte sur celle du navigateur. Un compte neuf garde la langue déjà lue
  // (enregistrée comme « détectée », sans jamais écraser un choix explicite ultérieur).
  useEffect(() => {
    const id = user?.id ?? null;
    if (!id || userIdRef.current === id) return;
    userIdRef.current = id;
    void (async () => {
      try {
        const res = await axios.get("/api/me/language", { validateStatus: (s) => s === 200 || s === 404 });
        const stored = res.status === 200 ? toLanguage(res.data?.data?.language ?? res.data?.language) : null;
        if (stored) {
          if (stored !== languageRef.current) setLanguageState(stored);
        } else {
          await axios.put("/api/me/language", { language: languageRef.current, ifUnset: true });
        }
      } catch {
        /* hors ligne : on garde la langue courante */
      }
    })();
  }, [user?.id]);
  useEffect(() => {
    if (!user) userIdRef.current = null;
  }, [user]);

  const setLanguage = useCallback((next: Language) => {
    if (!LANGUAGES.includes(next) || next === languageRef.current) return;
    setLanguageState(next);
    writeCookie(next);
    if (userIdRef.current) void axios.put("/api/me/language", { language: next }).catch(() => undefined);
  }, []);

  const t = useMemo(
    () => createTranslator(language, CATALOGS[language], language === "fr" ? null : CATALOGS.fr, reportMissing),
    [language],
  );
  const value = useMemo<I18nValue>(() => ({ language, languages: LANGUAGES, t, setLanguage }), [language, t, setLanguage]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n doit être utilisé dans <I18nProvider>");
  return ctx;
}

/** Dans un composant : `const t = useT()`, puis `t("clé", { paramètres })`. */
export function useT(): Translator {
  return useI18n().t;
}
