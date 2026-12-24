import { cookies, headers } from "next/headers";
import fr from "./fr.json";
import en from "./en.json";
import { DEFAULT_LANGUAGE, LANGUAGE_COOKIE, resolveLanguage, type Language } from "./config";
import { createTranslator, type Catalog } from "./translate";

export const CATALOGS: Record<Language, Catalog> = { fr, en };

/** Langue de cette requête : choix mémorisé (cookie) → langue du navigateur → français. */
export async function requestLanguage(): Promise<Language> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return resolveLanguage({
    cookie: cookieStore.get(LANGUAGE_COOKIE)?.value,
    acceptLanguage: headerStore.get("accept-language"),
  });
}

/** Le `t` de la requête en cours, pour les composants serveur (métadonnées de page par exemple). */
export async function serverTranslator() {
  const language = await requestLanguage();
  return createTranslator(language, CATALOGS[language], language === DEFAULT_LANGUAGE ? null : CATALOGS[DEFAULT_LANGUAGE]);
}
