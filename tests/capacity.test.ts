import { beforeEach, describe, expect, it, vi } from "vitest";
import { capacityUpdateBody, checkCapacity } from "@/lib/bff/capacity";

const core = vi.hoisted(() => ({ coreFetch: vi.fn() }));
vi.mock("@/lib/bff/coreBackend", () => ({ coreFetch: core.coreFetch, forwardedAuth: () => "Bearer t", coreErrorResponse: vi.fn() }));

import { POST } from "@/app/api/relay-points/apply/route";

describe("capacité d'accueil : règles", () => {
  it("entier de 1 à 10 000", () => {
    expect(checkCapacity(300, 0)).toEqual({ ok: true, capacity: 300 });
    expect(checkCapacity("300", 0)).toEqual({ ok: true, capacity: 300 });
    for (const bad of [0, -3, 2.5, "abc", "", null, undefined, 10001]) expect(checkCapacity(bad, 0)).toMatchObject({ ok: false, code: "INVALID_CAPACITY" });
  });
  it("jamais en dessous des colis déjà au point", () => {
    expect(checkCapacity(5, 8)).toEqual({ ok: false, code: "BELOW_HELD", held: 8 });
    expect(checkCapacity(8, 8)).toMatchObject({ ok: true });
  });
  it("le corps envoyé au Core garde tout le point et ne change que la capacité (pas les champs calculés)", () => {
    const body = capacityUpdateBody({ id: "p", name: "ABC-STORE", maxDeposits: 300, parcelCapacity: null, parcelsHeld: 4, freePlaces: 6, storageLength: 10 }, 250);
    expect(body).toEqual({ id: "p", name: "ABC-STORE", maxDeposits: 300, parcelCapacity: 250, storageLength: 10 });
  });
});

describe("candidature : la capacité déclarée est la capacité d'accueil", () => {
  beforeEach(() => { core.coreFetch.mockReset(); core.coreFetch.mockImplementation(async (path: string) => (path === "/api/addresses" ? { id: "a1" } : path.includes("freelancer") ? { coreFreelancerId: "f1" } : { id: "p1", createdAt: "2027-01-01T00:00:00Z" })); });

  it("envoie parcelCapacity (300), jamais le quota commercial maxDeposits", async () => {
    const res = await POST(new Request("http://x/api/relay-points/apply", { method: "POST", body: JSON.stringify({
      manager: { firstName: "A", lastName: "B", phone: "677000000", email: "a@b.cm" }, businessName: "ABC-STORE", type: "shop", country: "Cameroun", region: "Centre", city: "Yaoundé",
      address: "Route de Douala", latitude: 3.8, longitude: 11.5, capacity: 300,
    }) }) as never);
    expect(res.status).toBe(201);
    const call = core.coreFetch.mock.calls.find(([path]) => path === "/api/v1/gofp/relay-point-profiles");
    const sent = JSON.parse(call![1].body);
    expect(sent.parcelCapacity).toBe(300);
    expect(sent.maxDeposits).toBeUndefined();
  });
});
