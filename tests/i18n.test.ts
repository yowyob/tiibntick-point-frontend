import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const params = (v: string) => [...v.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("catalogues fr/en", () => {
  it("mêmes clés des deux côtés", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });

  it("paramètres écrits {{nom}} (une accolade simple ne serait jamais remplacée) et identiques dans les deux langues", () => {
    const frm = fr as Record<string, string>, enm = en as Record<string, string>;
    const single = Object.entries({ ...frm }).filter(([, v]) => /(?<!\{)\{\w+\}(?!\})/.test(v)).map(([k]) => k)
      .concat(Object.entries(enm).filter(([, v]) => /(?<!\{)\{\w+\}(?!\})/.test(v)).map(([k]) => k));
    expect(single).toEqual([]);
    const diverge = Object.keys(frm).filter((k) => JSON.stringify(params(frm[k])) !== JSON.stringify(params(enm[k] ?? "")));
    expect(diverge).toEqual([]);
  });

  it("aucun gabarit n'a trois accolades : « {{{nom}}} » s'affichait tel quel à l'écran", () => {
    const bad = [...Object.entries(fr as Record<string, string>), ...Object.entries(en as Record<string, string>)].filter(([, v]) => v.includes("{{{")).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
