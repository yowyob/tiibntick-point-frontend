import { describe, expect, it } from "vitest";
import { fillFrom, parseAddress } from "@/lib/addressParts";

describe("découpe de l'adresse d'un lieu", () => {
  it("adresse complète de la cartographie : ville, quartier, région, pays", () => {
    expect(parseAddress("Yao'Ba, Rue 1.884, Nlongkak, Yaoundé I, Communauté urbaine de Yaoundé, Mfoundi, Centre, Cameroun")).toEqual({ city: "Yaoundé", quarter: "Nlongkak", region: "Centre", country: "Cameroun" });
  });
  it("adresse courte : la dernière partie est la ville, majuscule rétablie", () => {
    expect(parseAddress("Carrefour Bastos, yaoundé")).toEqual({ city: "Yaoundé" });
    expect(parseAddress("Nouve route bastos, Yaounde")).toEqual({ city: "Yaounde" });
  });
  it("une rue n'est jamais prise pour un quartier, rien n'est deviné", () => {
    expect(parseAddress("Rue 1.884, Yaoundé I, Communauté urbaine de Yaoundé, Mfoundi, Centre, Cameroun").quarter).toBeUndefined();
    expect(parseAddress("Bastos")).toEqual({});
    expect(parseAddress("")).toEqual({});
    expect(parseAddress(null)).toEqual({});
  });
  it("le pays ne passe pas pour la ville", () => {
    expect(parseAddress("Douala, Cameroun")).toEqual({ country: "Cameroun", city: "Douala" });
  });
  it("le remplissage respecte ce que la personne a tapé et remplace ce qu'il avait posé lui-même", () => {
    const first = fillFrom({ city: "", address: "" }, {}, { city: "Yaoundé", address: "Carrefour Bastos" });
    expect(first.values).toEqual({ city: "Yaoundé", address: "Carrefour Bastos" });
    // un second lieu remplace les valeurs automatiques…
    const second = fillFrom({ city: "Yaoundé", address: "Carrefour Bastos" }, first.auto, { city: "Douala", address: "Akwa" });
    expect(second.values).toEqual({ city: "Douala", address: "Akwa" });
    // …mais pas ce que la personne a corrigé
    const third = fillFrom({ city: "Douala", address: "Chez moi, 12 rue X" }, second.auto, { city: "Limbe", address: "Autre" });
    expect(third.values).toEqual({ city: "Limbe" });
  });
});
