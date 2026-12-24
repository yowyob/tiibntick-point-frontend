import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { MANAGER_VIEWS } from "@/lib/managerViews";

/** Menu latéral de l'espace gestionnaire : chaque entrée ouvre une vue qui existe, avec ses libellés fr/en. */
const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");
const layout = read("src/app/rp-manager/layout.tsx");
const page = read("src/app/rp-manager/page.tsx");
const entries = [...layout.matchAll(/\{ view: (null|"[a-z]+"), labelKey: "([^"]+)"/g)].map((m) => ({ view: m[1] === "null" ? null : m[1].replace(/"/g, ""), key: m[2] }));

describe("menu latéral du gestionnaire de point relais", () => {
  it("a une entrée pour la vue d'ensemble et une par vue", () => {
    expect(entries.filter((e) => e.view === null)).toHaveLength(1);
    expect(entries.filter((e) => e.view).map((e) => e.view).sort()).toEqual([...MANAGER_VIEWS].sort());
  });
  it("chaque vue du menu est rendue par la page", () => {
    for (const v of MANAGER_VIEWS) expect(page, v).toContain(`view === "${v}"`);
  });
  it("chaque libellé (long et court) existe en français et en anglais", () => {
    for (const e of entries) {
      for (const k of [e.key, `${e.key}_short`]) {
        expect((fr as Record<string, string>)[k], `fr ${k}`).toBeTruthy();
        expect((en as Record<string, string>)[k], `en ${k}`).toBeTruthy();
      }
    }
  });
});

describe("suivi sur la carte Link", () => {
  it("ouvre Link sur le colis, avec le code encodé", async () => {
    const { trackOnMapUrl, linkBaseUrl } = await import("@/lib/linkUrl");
    expect(trackOnMapUrl("TNT-8F3K2A")).toBe(`${linkBaseUrl()}/?track=TNT-8F3K2A`);
    expect(trackOnMapUrl("a b/c")).toContain("?track=a%20b%2Fc");
  });
  it("les codes de suivi du tableau des envois portent le bouton, libellés fr/en présents", () => {
    expect(read("src/components/console/ShipmentsPanel.tsx")).toContain("<TrackLink code=");
    for (const k of ["track.on_map", "track.new_tab"]) { expect((fr as Record<string, string>)[k]).toBeTruthy(); expect((en as Record<string, string>)[k]).toBeTruthy(); }
  });
});

describe("covoiturage de colis (lien vers Link)", () => {
  it("pointe vers la page de covoiturage de Link et est affiché dans les colis attendus", async () => {
    const { poolingUrl, linkBaseUrl } = await import("@/lib/linkUrl");
    expect(poolingUrl()).toBe(`${linkBaseUrl()}/pooling`);
    expect(read("src/app/rp-manager/page.tsx")).toContain("<PoolingLink />");
    for (const k of ["pooling.title", "pooling.text"]) { expect((fr as Record<string, string>)[k]).toBeTruthy(); expect((en as Record<string, string>)[k]).toBeTruthy(); }
  });
});
