import type { RelayPoint } from "@/types/relayPoint";

/**
 * Charge utile d'un envoi pris au comptoir d'un point relais, au contrat du Core : `AddressDTO = { type, address: {
 * street, landmark, quarter, city, region, country, coordinates } }` (une adresse « à plat » serait ignorée en silence).
 * Le colis est remis au comptoir : l'adresse d'enlèvement est celle du point lui-même.
 */
export type Payment = "cash" | "mobile" | "recipient";
export const VEHICLE_CHOICES = ["MOTORBIKE", "CAR", "TRUCK"] as const;

export interface Party { firstName: string; lastName: string; phone: string; email: string }
export interface Destination { street: string; city: string; latitude?: number; longitude?: number; relayPointId?: string }
export interface Parcel { designation: string; description: string; weightKg: string; lengthCm: string; widthCm: string; heightCm: string; fragile: boolean; perishable: boolean; vehicle: "" | (typeof VEHICLE_CHOICES)[number] }
export interface Draft { mode: "QUOTE" | "GO"; shipper: Party; recipient: Party; destination: Destination; parcel: Parcel; payment: Payment }

export const emptyParty = (): Party => ({ firstName: "", lastName: "", phone: "", email: "" });
export const emptyDraft = (): Draft => ({
  mode: "QUOTE", shipper: emptyParty(), recipient: emptyParty(), destination: { street: "", city: "" },
  parcel: { designation: "", description: "", weightKg: "", lengthCm: "", widthCm: "", heightCm: "", fragile: false, perishable: false, vehicle: "" }, payment: "cash",
});

/** Forme internationale : « 6 77 12 34 56 » → « +237677123456 » ; « + » et « 00 » restent tels quels. */
export function normalizePhone(raw: string, dialCode = "+237"): string {
  const compact = raw.replace(/[\s.\-()]/g, "");
  if (!compact) return "";
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("00")) return `+${compact.slice(2)}`;
  return `${dialCode}${compact.replace(/^0+/, "")}`;
}
export const isValidPhone = (p: string) => /^\+\d{8,15}$/.test(p);
export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

const positive = (v: string) => { const n = Number(v.replace(",", ".")); return Number.isFinite(n) && n > 0; };
const num = (v: string) => { if (!v.trim()) return undefined; const n = Number(v.replace(",", ".")); return Number.isFinite(n) ? n : undefined; };

export type Errors = Record<string, "required" | "phone" | "email" | "positive">;

export function validate(d: Draft): Errors {
  const e: Errors = {};
  const need = (k: string, v: string) => { if (!v.trim()) e[k] = "required"; };
  for (const [prefix, p] of [["shipper", d.shipper], ["recipient", d.recipient]] as const) {
    need(`${prefix}.firstName`, p.firstName); need(`${prefix}.lastName`, p.lastName); need(`${prefix}.phone`, p.phone);
    if (p.phone.trim() && !isValidPhone(normalizePhone(p.phone))) e[`${prefix}.phone`] = "phone";
    if (p.email.trim() && !isValidEmail(p.email)) e[`${prefix}.email`] = "email";
  }
  need("destination.city", d.destination.city);
  if (!d.destination.relayPointId) need("destination.street", d.destination.street);
  need("parcel.designation", d.parcel.designation);
  if (!positive(d.parcel.weightKg)) e["parcel.weightKg"] = d.parcel.weightKg.trim() ? "positive" : "required";
  for (const k of ["lengthCm", "widthCm", "heightCm"] as const) if (d.parcel[k].trim() && !positive(d.parcel[k])) e[`parcel.${k}`] = "positive";
  return e;
}

/** Pays par défaut d'une adresse sans pays (le réseau de points relais est au Cameroun). */
const DEFAULT_COUNTRY = "Cameroun";

const address = (type: "PRIMARY" | "SECONDARY", a: { street?: string; landmark?: string; city: string; region?: string; country?: string; latitude?: number; longitude?: number }) => {
  const hasCoords = Number.isFinite(a.latitude) && Number.isFinite(a.longitude) && !(a.latitude === 0 && a.longitude === 0);
  return {
    type,
    address: {
      street: a.street?.trim() || undefined, landmark: a.landmark?.trim() || undefined, city: a.city.trim(),
      region: a.region || undefined, country: a.country || DEFAULT_COUNTRY,
      ...(hasCoords ? { coordinates: { latitude: a.latitude, longitude: a.longitude } } : {}),
    },
  };
};

/** L'adresse d'enlèvement : celle du point relais où le client dépose son colis. */
export const pickupOf = (point: Pick<RelayPoint, "address" | "lieuDit" | "city" | "region" | "country" | "latitude" | "longitude">) =>
  address("PRIMARY", { street: point.address, landmark: point.lieuDit, city: point.city, region: point.region, country: point.country, latitude: point.latitude, longitude: point.longitude });

const packetOf = (p: Parcel) => ({
  designation: p.designation.trim(), description: p.description.trim() || undefined, weight: num(p.weightKg),
  length: num(p.lengthCm), width: num(p.widthCm), height: num(p.heightCm), fragile: p.fragile, isPerishable: p.perishable,
});

/** Le titre de l'annonce : la désignation du colis. */
export const titleOf = (d: Draft) => d.parcel.designation.trim();

/** Le corps envoyé au BFF pour un envoi pris au comptoir de `point` ; le client, lui, est le propriétaire du jeton. */
export function buildPayload(d: Draft, point: Parameters<typeof pickupOf>[0]): Record<string, unknown> {
  const pickupAddress = pickupOf(point);
  // Le Core exige un pays sur toute adresse (« country is required ») : le formulaire n'en demande pas pour la destination,
  // un envoi au guichet reste dans le pays du point qui le prend.
  const deliveryAddress = address("SECONDARY", { street: d.destination.street, city: d.destination.city, country: point.country || DEFAULT_COUNTRY, latitude: d.destination.latitude, longitude: d.destination.longitude });
  const common = {
    title: titleOf(d), description: d.parcel.description.trim() || undefined, paymentMethod: d.payment,
    transportMethod: d.parcel.vehicle || undefined, requiredVehicleType: d.parcel.vehicle || undefined,
    pickupAddress, deliveryAddress, packet: packetOf(d.parcel),
  };
  const s = d.shipper, r = d.recipient;
  if (d.mode === "GO") {
    return {
      ...common, targetRelayPointId: d.destination.relayPointId || undefined,
      senderFirstName: s.firstName.trim(), senderLastName: s.lastName.trim(), senderPhone: normalizePhone(s.phone),
      recipientFirstName: r.firstName.trim(), recipientLastName: r.lastName.trim(), recipientPhone: normalizePhone(r.phone),
    };
  }
  return {
    ...common, pricingMode: "QUOTE_REQUEST", destinationRelayPointId: d.destination.relayPointId || undefined,
    shipperFirstName: s.firstName.trim(), shipperLastName: s.lastName.trim(), shipperEmail: s.email.trim(), shipperPhone: normalizePhone(s.phone),
    recipientFirstName: r.firstName.trim(), recipientLastName: r.lastName.trim(), recipientEmail: r.email.trim(), recipientPhone: normalizePhone(r.phone),
  };
}
