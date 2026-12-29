import { describe, expect, it } from "vitest";
import { availabilityKey, initialsOf, isSearchTooShort, normalizeCouriers, queryReadiness, safePhotoUrl } from "@/lib/courierSearch";
import { normalizeParcelMessage, wasContentMasked } from "@/lib/parcelCodes";

const ID = "44444444-4444-4444-8444-444444444444";

describe("queryReadiness : la règle du Core (3 caractères au moins)", () => {
  it.each([
    ["", "empty"], ["   ", "empty"], ["P", "too_short"], ["Pa", "too_short"], [" Pa ", "too_short"], ["69", "too_short"],
    ["Pau", "ready"], ["  Paul ", "ready"], ["699", "ready"], ["+237 6 99 00 11 22", "ready"],
  ])("%j → %s", (q, expected) => { expect(queryReadiness(q)).toBe(expected); });
});

describe("normalizeCouriers : seuls les champs permis, jamais de téléphone", () => {
  it("garde identifiant, nom, photo sûre, disponibilité et note bornée ; jette le reste, les doublons et les lignes sans identifiant valide", () => {
    const out = normalizeCouriers([
      { userId: ID, displayName: " Paul M. ", photoUrl: "https://img.test/p.jpg", availability: "AVAILABLE", rating: 7, phone: "+237600000000", email: "a@b.c" },
      { userId: ID, displayName: "Doublon" },
      { userId: "x", displayName: "Sans id" },
      { userId: "55555555-5555-4555-8555-555555555555", displayName: "" },
      null,
    ]);
    expect(out).toEqual([{ userId: ID, displayName: "Paul M.", photoUrl: "https://img.test/p.jpg", availability: "AVAILABLE", rating: 5 }]);
    expect(JSON.stringify(out)).not.toContain("237600000000");
  });
  it("disponibilité inconnue ou absente : UNKNOWN ; note absente : null ; réponse qui n'est pas une liste : []", () => {
    expect(normalizeCouriers([{ userId: ID, displayName: "A", availability: "BUSY" }])[0]).toMatchObject({ availability: "UNKNOWN", rating: null, photoUrl: null });
    expect(normalizeCouriers({ error: true })).toEqual([]);
    expect(availabilityKey("AVAILABLE")).toBe("parcel.courier.available");
    expect(availabilityKey("PAUSED")).toBe("parcel.courier.paused");
    expect(availabilityKey("UNKNOWN")).toBe("parcel.courier.unknown");
  });
  it("photo : https ou image data seulement", () => {
    expect(safePhotoUrl("https://a.test/x.png")).toBe("https://a.test/x.png");
    expect(safePhotoUrl("data:image/png;base64,iVBORw0KGgo=")).toMatch(/^data:image\/png/);
    for (const bad of ["http://a.test/x.png", "javascript:alert(1)", "/relative/x.png", "data:text/html;base64,AAAA", "https://a.test/ x", 12, null]) expect(safePhotoUrl(bad)).toBeNull();
  });
  it("initiales", () => { expect(initialsOf("Paul M.")).toBe("PM"); expect(initialsOf("awa")).toBe("A"); expect(initialsOf("")).toBe(""); });
});

describe("isSearchTooShort", () => {
  it("400 avec SEARCH_TOO_SHORT (corps ou properties) seulement", () => {
    expect(isSearchTooShort({ response: { status: 400, data: { code: "SEARCH_TOO_SHORT" } } })).toBe(true);
    expect(isSearchTooShort({ response: { status: 400, data: { properties: { code: "SEARCH_TOO_SHORT" } } } })).toBe(true);
    expect(isSearchTooShort({ response: { status: 400, data: { code: "AUTRE" } } })).toBe(false);
    expect(isSearchTooShort({ response: { status: 500, data: { code: "SEARCH_TOO_SHORT" } } })).toBe(false);
    expect(isSearchTooShort(undefined)).toBe(false);
  });
});

describe("avertissement CONTENT_MASKED du chat", () => {
  it("lu sur la réponse à l'envoi, absent d'un message ordinaire", () => {
    const sent = normalizeParcelMessage({ id: "m", kind: "TEXT", content: "••••••", warning: "CONTENT_MASKED" });
    expect(sent.warning).toBe("CONTENT_MASKED");
    expect(wasContentMasked(sent)).toBe(true);
    const plain = normalizeParcelMessage({ id: "m2", kind: "TEXT", content: "Bonjour" });
    expect(plain.warning).toBeUndefined();
    expect(wasContentMasked(plain)).toBe(false);
    expect(wasContentMasked(normalizeParcelMessage({ id: "m3", warning: "AUTRE" }))).toBe(false);
  });
});

describe("searchCouriers (service, via le BFF de ce front)", () => {
  it("appelle la route du point avec le texte en paramètre, sans cache, annulable ; le téléphone éventuel est jeté", async () => {
    const { vi } = await import("vitest");
    const client = { get: vi.fn().mockResolvedValue({ data: [{ userId: ID, displayName: "Paul M.", phone: "+237600000000", availability: "AVAILABLE", rating: 4 }] }) };
    vi.resetModules();
    vi.doMock("@/lib/axios", () => ({ default: client }));
    const { searchCouriers } = await import("@/services/parcelCodeService");
    const controller = new AbortController();
    const out = await searchCouriers("p-1", "Paul", controller.signal);
    expect(client.get).toHaveBeenCalledWith("/api/relay-points/p-1/couriers/search", { params: { q: "Paul" }, signal: controller.signal, headers: { "Cache-Control": "no-store" } });
    expect(out).toEqual([{ userId: ID, displayName: "Paul M.", photoUrl: null, availability: "AVAILABLE", rating: 4 }]);
    vi.doUnmock("@/lib/axios");
  });
});
