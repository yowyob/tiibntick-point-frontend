import { DEFAULT_LANGUAGE, type Language } from "./config";
import { formatMessage, type Params } from "./format";

/** Textes d'une langue : clé → gabarit (`{{nom}}`, `{{n:plural|one=# colis|other=# colis}}`…, voir format.ts). */
export type Catalog = Record<string, string>;

/**
 * Construit le `t` d'une personne. Une clé absente dans sa langue montre le texte français plutôt qu'une clé brute ;
 * absente partout, elle montre la clé (et on la signale une fois, pour qu'on la trouve et la corrige).
 */
export function createTranslator(language: Language, catalog: Catalog, fallback: Catalog | null, onMissing?: (key: string) => void) {
  return (key: string, params?: Params): string => {
    const template = catalog[key] ?? fallback?.[key];
    if (template === undefined) {
      onMissing?.(key);
      return key;
    }
    return formatMessage(template, language, params);
  };
}

export type Translator = ReturnType<typeof createTranslator>;
export { DEFAULT_LANGUAGE };
