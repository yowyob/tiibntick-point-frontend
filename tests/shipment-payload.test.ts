import { describe, expect, it } from "vitest";
import { buildPayload, emptyDraft, normalizePhone, validate, type Draft } from "@/lib/shipments/payload";

const point = { address: "Rue des Palmiers", lieuDit: "Face pharmacie", city: "Douala", region: "Littoral", country: "Cameroun", latitude: 4.05, longitude: 9.7 };
const filled = (over: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(),
  shipper: { firstName: "Awa", lastName: "Mballa", phone: "6 77 12 34 56", email: "" },
  recipient: { firstName: "Paul", lastName: "Ekani", phone: "+237699000000", email: "" },
  destination: { street: "Avenue Kennedy", city: "Yaoundé", latitude: 3.86, longitude: 11.5 },
  parcel: { ...emptyDraft().parcel, designation: "Chaussures", weightKg: "1,5" },
  ...over,
});

describe("envoi au guichet", () => {
  it("numéros de téléphone : forme internationale", () => {
    expect(normalizePhone("6 77 12 34 56")).toBe("+237677123456");
    expect(normalizePhone("0677123456")).toBe("+237677123456");
    expect(normalizePhone("00237677123456")).toBe("+237677123456");
    expect(normalizePhone("+33612345678")).toBe("+33612345678");
  });

  it("un brouillon complet est valide ; un brouillon vide signale chaque champ requis", () => {
    expect(validate(filled())).toEqual({});
    const e = validate(emptyDraft());
    expect(e["shipper.firstName"]).toBe("required");
    expect(e["destination.city"]).toBe("required");
    expect(e["parcel.weightKg"]).toBe("required");
  });

  it("refuse téléphone, e-mail et poids invalides", () => {
    const d = filled({ shipper: { firstName: "A", lastName: "B", phone: "12", email: "pas-un-mail" }, parcel: { ...emptyDraft().parcel, designation: "x", weightKg: "-2" } });
    expect(validate(d)).toMatchObject({ "shipper.phone": "phone", "shipper.email": "email", "parcel.weightKg": "positive" });
  });

  it("vers un point relais, l'adresse de rue n'est plus exigée", () => {
    const d = filled({ destination: { street: "", city: "Douala", relayPointId: "r-9" } });
    expect(validate(d)["destination.street"]).toBeUndefined();
  });

  it("devis : annonce au contrat du Core (adresse imbriquée, enlèvement = le point), sans client", () => {
    const p = buildPayload(filled(), point) as Record<string, any>;
    expect(p.pricingMode).toBe("QUOTE_REQUEST");
    expect(p.clientId).toBeUndefined();
    expect(p.pickupAddress).toEqual({ type: "PRIMARY", address: { street: "Rue des Palmiers", landmark: "Face pharmacie", city: "Douala", region: "Littoral", country: "Cameroun", coordinates: { latitude: 4.05, longitude: 9.7 } } });
    expect(p.deliveryAddress.address.coordinates).toEqual({ latitude: 3.86, longitude: 11.5 });
    expect(p.shipperPhone).toBe("+237677123456");
    expect(p.packet).toMatchObject({ designation: "Chaussures", weight: 1.5 });
  });

  it("prix fixe : besoin de livraison avec expéditeur, destinataire et relais cible", () => {
    const p = buildPayload(filled({ mode: "GO", destination: { street: "R", city: "Douala", relayPointId: "r-9" } }), point) as Record<string, any>;
    expect(p.pricingMode).toBeUndefined();
    expect(p.targetRelayPointId).toBe("r-9");
    expect(p.senderFirstName).toBe("Awa");
    expect(p.recipientPhone).toBe("+237699000000");
  });

  it("toute adresse envoyée porte un pays : le Core refuse « country is required » (l'envoi ne partait pas)", () => {
    for (const mode of ["QUOTE", "GO"] as const) {
      const p = buildPayload(filled({ mode }), point) as Record<string, any>;
      expect(p.deliveryAddress.address.country).toBe("Cameroun");
      expect(p.pickupAddress.address.country).toBe("Cameroun");
    }
    const noCountry = buildPayload(filled(), { ...point, country: "" }) as Record<string, any>;
    expect(noCountry.pickupAddress.address.country).toBe("Cameroun");
    expect(noCountry.deliveryAddress.address.country).toBe("Cameroun");
  });
});
