import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

/** Faux Core : on enregistre ce qu'il reçoit et on choisit ce qu'il répond, route par route. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string }[] = [];
let answers: Record<string, { status: number; body?: unknown }> = {};

const MINE = { id: "p-1", coreRelayPointId: "r-1", name: "Pharmacie du Carrefour", status: "APPROVED", isActive: true };
const OTHER = { id: "p-2", coreRelayPointId: "r-2", name: "Kiosque Bastos", status: "PENDING", isActive: true };
const BASE = "/api/v1/gofp/relay-point-profiles";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
    seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization });
    const answer = answers[key] ?? { status: 404, body: { message: `inconnu ${key}` } };
    res.writeHead(answer.status, { "content-type": "application/json" });
    res.end(answer.body === undefined ? "" : JSON.stringify(answer.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  seen = [];
  answers = {};
});
afterEach(() => vi.restoreAllMocks());

const req = (url: string, init: { method?: string; auth?: string | null; body?: unknown } = {}) =>
  new NextRequest(`http://app.test${url}`, {
    method: init.method ?? "GET",
    headers: { ...(init.auth === null ? {} : { authorization: init.auth ?? "Bearer tok" }), "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

describe("coreFetch : jamais de réponse périmée du cache de Next", () => {
  it("demande toujours cache: no-store (le stock et le statut doivent être ceux du moment)", async () => {
    const { coreFetch } = await import("@/lib/bff/coreBackend");
    answers["GET /x"] = { status: 200, body: { n: 1 } };
    const spy = vi.spyOn(globalThis, "fetch");
    await coreFetch("/x", { authorization: "Bearer tok" });
    expect((spy.mock.calls[0][1] as RequestInit).cache).toBe("no-store");
  });

  it("renvoie la réponse suivante du Core, pas la première gardée en mémoire", async () => {
    const { coreFetch } = await import("@/lib/bff/coreBackend");
    answers["GET /x"] = { status: 200, body: { n: 1 } };
    expect(await coreFetch("/x")).toEqual({ n: 1 });
    answers["GET /x"] = { status: 200, body: { n: 2 } };
    expect(await coreFetch("/x")).toEqual({ n: 2 });
  });
});

describe("stock du point : le code de suivi public vient de la vue de garde (D-419)", () => {
  const DEPOSIT = { id: "d1", packetId: "11111111-0000-4000-8000-000000000001", relayPointId: "r-1", status: "DELIVERED", createdAt: "2027-01-01T08:00:00Z" };

  it("chaque colis porte le code public lu dans la garde ; un colis sans code n'en invente pas", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/parcels/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [DEPOSIT, { ...DEPOSIT, id: "d2", packetId: "22222222-0000-4000-8000-000000000002" }] };
    answers["GET /api/relay-deposits/relay-point/p-1/storage"] = { status: 200, body: [{ deposit: { packetId: DEPOSIT.packetId }, trackingCode: "TNT-20270101-ABCDEFGH" }] };
    const body = await (await GET(req("/api/relay-points/p-1/parcels"), { params: Promise.resolve({ id: "p-1" }) })).json();
    expect(body.data[0]).toMatchObject({ trackingNumber: DEPOSIT.packetId, trackingCode: "TNT-20270101-ABCDEFGH" });
    expect(body.data[1].trackingCode).toBeUndefined();
  });

  it("la garde en panne ne masque jamais le stock : les colis restent, sans lien vers la carte", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/parcels/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [DEPOSIT] };
    answers["GET /api/relay-deposits/relay-point/p-1/storage"] = { status: 503, body: { message: "indisponible" } };
    const res = await GET(req("/api/relay-points/p-1/parcels"), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].trackingCode).toBeUndefined();
  });
});

describe("mine : les points du propriétaire (D-225)", () => {
  it("myRelayPoints : 404 du Core = aucun point, une panne remonte", async () => {
    const { myRelayPoints } = await import("@/lib/bff/mine");
    expect(await myRelayPoints("Bearer tok")).toEqual([]);
    answers[`GET ${BASE}/mine/all`] = { status: 503, body: { message: "Service indisponible" } };
    await expect(myRelayPoints("Bearer tok")).rejects.toMatchObject({ status: 503 });
  });

  it("ownedRelayPoint : trouve par id de profil ou id de point du Core, refuse un point étranger ou sans jeton", async () => {
    const { ownedRelayPoint } = await import("@/lib/bff/mine");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    expect((await ownedRelayPoint(req("/x"), "p-1"))?.id).toBe("p-1");
    expect((await ownedRelayPoint(req("/x"), "r-1"))?.id).toBe("p-1");
    expect(await ownedRelayPoint(req("/x"), "p-2")).toBeNull();
    expect(await ownedRelayPoint(req("/x", { auth: null }), "p-1")).toBeNull();
  });

  it("transmet le jeton de la personne au Core, jamais un autre", async () => {
    const { myRelayPoints } = await import("@/lib/bff/mine");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [] };
    await myRelayPoints("Bearer abc");
    expect(seen[0].auth).toBe("Bearer abc");
  });
});

describe("colis attendus : seulement pour le point courant de la session", () => {
  it("403 pour un point qui n'est pas au propriétaire, sans appeler la liste des colis", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/expected-parcels/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    const res = await GET(req("/api/relay-points/p-2/expected-parcels"), { params: Promise.resolve({ id: "p-2" }) });
    expect(res.status).toBe(403);
    expect(seen.some((s) => s.url.includes("expected-parcels"))).toBe(false);
  });

  it("409 NOT_CURRENT_POINT pour un autre point du propriétaire", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/expected-parcels/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE, OTHER] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
    const res = await GET(req("/api/relay-points/p-2/expected-parcels"), { params: Promise.resolve({ id: "p-2" }) });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("NOT_CURRENT_POINT");
  });

  it("un chauffeur d'équipe (403 sur /mine, pas de droit de lecture du point) garde sa session et son point", async () => {
    const { GET } = await import("@/app/api/relay-auth/me/route");
    answers["GET /api/auth/me"] = { status: 200, body: { id: "u-driver", firstName: "Paul", lastName: "Chauffeur", email: "paul@example.test" } };
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    answers[`GET ${BASE}/mine`] = { status: 403, body: { message: "Your role does not allow this on this relay point" } };
    const res = await GET(req("/api/relay-auth/me"));
    expect(res.status).toBe(200);
    const data = (await res.json()).data;
    expect(data.currentRelayPointId).toBe("p-1");
    expect(data.managedRelayPointIds).toEqual(["p-1"]);
  });

  it("le rôle que le Core donne avec chaque point (callerOwner, callerRoles) est transmis, point par point", async () => {
    const { GET } = await import("@/app/api/relay-auth/me/route");
    answers["GET /api/auth/me"] = { status: 200, body: { id: "u-1", firstName: "Awa" } };
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [
      { ...MINE, callerOwner: true, callerRoles: [] },
      { ...OTHER, callerOwner: false, callerRoles: ["RELAY_OPERATOR", "RELAY_POINT_DRIVER"] },
    ] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
    const data = (await (await GET(req("/api/relay-auth/me"))).json()).data;
    expect(data.relayPoints[0].myRole).toEqual({ owner: true, roles: [] });
    expect(data.relayPoints[1].myRole).toEqual({ owner: false, roles: ["RELAY_OPERATOR", "RELAY_POINT_DRIVER"] });
  });

  it("un Core plus ancien, sans ces champs : pas de rôle inventé", async () => {
    const { GET } = await import("@/app/api/relay-auth/me/route");
    answers["GET /api/auth/me"] = { status: 200, body: { id: "u-1" } };
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
    expect((await (await GET(req("/api/relay-auth/me"))).json()).data.relayPoints[0].myRole).toBeUndefined();
  });

  it("mais un jeton refusé par le Core (/api/auth/me en 401) reste une session invalide", async () => {
    const { GET } = await import("@/app/api/relay-auth/me/route");
    answers["GET /api/auth/me"] = { status: 401, body: { message: "Unauthorized" } };
    const res = await GET(req("/api/relay-auth/me"));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Session invalide");
  });

  it("200 avec la liste du Core pour le point courant", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/expected-parcels/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE, OTHER] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
    answers[`GET ${BASE}/mine/expected-parcels`] = { status: 200, body: [{ deliveryNeedId: "n1", title: "Colis" }] };
    const res = await GET(req("/api/relay-points/p-1/expected-parcels"), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([{ deliveryNeedId: "n1", title: "Colis" }]);
  });

  it("401 sans jeton", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/expected-parcels/route");
    const res = await GET(req("/api/relay-points/p-1/expected-parcels", { auth: null }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(401);
  });
});

describe("validation d'une candidature : relais du PATCH /{id}/status", () => {
  const call = async (body: unknown, auth: string | null = "Bearer tok") => {
    const { POST } = await import("@/app/api/relay-points/applications/[id]/validate/route");
    return POST(req("/api/relay-points/applications/p-2/validate", { method: "POST", body, auth }), { params: Promise.resolve({ id: "p-2" }) });
  };

  it("approuver : status=APPROVED, sans motif", async () => {
    answers[`PATCH ${BASE}/p-2/status`] = { status: 200, body: { ...OTHER, status: "APPROVED" } };
    const res = await call({ approved: true, reason: "ignoré" });
    expect(res.status).toBe(200);
    expect(seen[0]).toMatchObject({ method: "PATCH", url: `${BASE}/p-2/status?status=APPROVED` });
  });

  it("refuser : status=REJECTED avec le motif nettoyé", async () => {
    answers[`PATCH ${BASE}/p-2/status`] = { status: 200, body: { ...OTHER, status: "REJECTED" } };
    await call({ approved: false, reason: "  Adresse introuvable " });
    expect(seen[0].url).toBe(`${BASE}/p-2/status?status=REJECTED&reason=Adresse+introuvable`);
  });

  it("400 sans `approved`, 401 sans jeton, et le refus du Core (403, 409) est relayé tel quel", async () => {
    expect((await call({})).status).toBe(400);
    expect((await call({ approved: true }, null)).status).toBe(401);
    answers[`PATCH ${BASE}/p-2/status`] = { status: 403, body: { message: "Permission requise" } };
    expect((await call({ approved: true })).status).toBe(403);
    answers[`PATCH ${BASE}/p-2/status`] = { status: 409, body: { message: "Transition refusée" } };
    expect((await call({ approved: true })).status).toBe(409);
  });
});

describe("flotte : routes du point COURANT, jamais d'agence ni d'organisation venues du client", () => {
  const FLEET = `${BASE}/mine/fleet`;
  const own = () => {
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE, OTHER] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
  };

  it("403 pour un point étranger, 409 NOT_CURRENT_POINT pour un autre point du propriétaire, 401 sans jeton", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/fleet/vehicles/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-9" }) })).status).toBe(403);
    own();
    const other = await GET(req("/x"), { params: Promise.resolve({ id: "p-2" }) });
    expect(other.status).toBe(409);
    expect((await other.json()).code).toBe("NOT_CURRENT_POINT");
    expect((await GET(req("/x", { auth: null }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(401);
    expect(seen.some((s) => s.url.includes("/fleet/"))).toBe(false);
  });

  it("liste : filtre d'état connu seulement, jeton transmis", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/fleet/vehicles/route");
    own();
    answers[`GET ${FLEET}/vehicles`] = { status: 200, body: [{ id: "v1", registrationNumber: "LT-1" }] };
    const res = await GET(req("/x?status=ASSIGNED"), { params: Promise.resolve({ id: "p-1" }) });
    expect((await res.json()).data).toHaveLength(1);
    await GET(req("/x?status=NIMPORTE;QUOI"), { params: Promise.resolve({ id: "p-1" }) });
    const calls = seen.filter((s) => s.url.includes("/fleet/vehicles"));
    expect(calls[0].url).toContain("?status=ASSIGNED");
    expect(calls[1].url).not.toContain("status");
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
  });

  it("enregistrement : seuls les champs d'un véhicule passent (pas d'agence, d'organisation ni de tenant)", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/fleet/vehicles/route");
    own();
    let sent: Record<string, unknown> = {};
    answers[`POST ${FLEET}/vehicles`] = { status: 200, body: { id: "v1" } };
    const spy = vi.spyOn(globalThis, "fetch");
    const res = await POST(req("/x", { method: "POST", body: { registrationNumber: "LT-1", brand: "Yamaha", model: "C", yearOfManufacture: 2022, type: "MOTORCYCLE", maxWeightKg: 60, maxVolumeM3: 0.3, agencyId: "pirate", organizationId: "pirate", tenantId: "pirate" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(201);
    const call = spy.mock.calls.find((c) => String(c[0]).endsWith("/fleet/vehicles") && (c[1] as RequestInit).method === "POST");
    sent = JSON.parse(String((call![1] as RequestInit).body));
    expect(Object.keys(sent).sort()).toEqual(["brand", "hasRefrigeration", "maxVolumeM3", "maxWeightKg", "model", "registrationNumber", "type", "yearOfManufacture"]);
  });

  it("actions : liste blanche (aucun chemin libre), identifiant de véhicule validé, refus du Core relayé avec son code", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/fleet/vehicles/[vehicleId]/[action]/route");
    own();
    const V = "11111111-2222-3333-4444-555555555555";
    expect((await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", vehicleId: V, action: "../../admin" }) })).status).toBe(404);
    expect((await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", vehicleId: "pas-un-uuid", action: "retire" }) })).status).toBe(404);
    expect(seen.length).toBe(0);
    answers[`POST ${FLEET}/vehicles/${V}/driver/release`] = { status: 200, body: { id: V, status: "AVAILABLE" } };
    expect((await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", vehicleId: V, action: "driver-release" }) })).status).toBe(200);
    answers[`POST ${FLEET}/vehicles/${V}/retire`] = { status: 409, body: { message: "état", code: "VEHICLE_STATE" } };
    const refused = await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", vehicleId: V, action: "retire" }) });
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("VEHICLE_STATE");
  });

  it("conducteurs : q borné, ou conducteurs de la flotte (assigned)", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/fleet/drivers/route");
    own();
    answers[`GET ${FLEET}/drivers`] = { status: 200, body: [{ id: "d1", firstName: "Awa" }] };
    await GET(req(`/x?q=${"a".repeat(200)}`), { params: Promise.resolve({ id: "p-1" }) });
    await GET(req("/x?assigned=1"), { params: Promise.resolve({ id: "p-1" }) });
    const calls = seen.filter((s) => s.url.includes("/fleet/drivers"));
    expect(calls[0].url.length).toBeLessThan(150);
    expect(calls[1].url).toContain("assigned=true");
  });
});

describe("envois du guichet : routes du point, le Core décide et facture le propriétaire", () => {
  const A = { id: "a-1", title: "Colis", status: "PUBLISHED", pricingMode: "QUOTE_REQUEST" };
  const SHIP = `${BASE}/mine/shipments`;
  const AID = "aaaaaaaa-2222-3333-4444-555555555555";
  const RID = "11111111-2222-3333-4444-555555555555";
  const own = () => { answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] }; answers[`GET ${BASE}/mine`] = { status: 200, body: MINE }; };

  it("liste : la route du point (jamais /api/announcements/mine), 403 pour un point étranger, 409 hors point courant", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/shipments/route");
    own();
    answers[`GET ${SHIP}`] = { status: 200, body: [A] };
    expect((await (await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) })).json()).data).toEqual([A]);
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-9" }) })).status).toBe(403);
    expect(seen.some((s) => s.url.startsWith("/api/announcements"))).toBe(false);
    answers[`GET ${BASE}/mine`] = { status: 200, body: { ...MINE, id: "p-2" } };
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(409);
  });

  it("création : routes du point, jamais de client dans le corps, mode inconnu refusé, refus du Core relayé", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/shipments/route");
    own();
    const spy = vi.spyOn(globalThis, "fetch");
    answers[`POST ${SHIP}/announcements`] = { status: 201, body: { id: "a-2" } };
    answers[`POST ${SHIP}/delivery-needs`] = { status: 201, body: { id: "n-1" } };
    expect((await POST(req("/x", { method: "POST", body: { mode: "AUTRE", title: "x" } }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(400);
    expect((await POST(req("/x", { method: "POST", body: { mode: "QUOTE", title: "x", clientId: "autre", userId: "autre" } }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(201);
    expect((await POST(req("/x", { method: "POST", body: { mode: "GO", title: "y" } }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(201);
    const posts = spy.mock.calls.filter((c) => (c[1] as RequestInit)?.method === "POST");
    expect(posts.map((c) => new URL(String(c[0])).pathname)).toEqual([`${SHIP}/announcements`, `${SHIP}/delivery-needs`]);
    const body = JSON.parse(String((posts[0][1] as RequestInit).body));
    expect(body.clientId).toBeUndefined();
    expect(body.userId).toBeUndefined();
    expect(body.mode).toBeUndefined();
    answers[`POST ${SHIP}/announcements`] = { status: 403, body: { message: "Your role does not allow this" } };
    expect((await POST(req("/x", { method: "POST", body: { mode: "QUOTE", title: "x" } }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(403);
  });

  it("affectation directe (D-423) : un livreur choisi passe par /dispatch avec le besoin, jamais pour un envoi sur devis", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/shipments/route");
    own();
    const spy = vi.spyOn(globalThis, "fetch");
    answers[`POST ${SHIP}/dispatch`] = { status: 201, body: { id: "n-2", announcementId: "a-9" } };
    const ok = await POST(req("/x", { method: "POST", body: { mode: "GO", title: "y", clientId: "autre", driverId: "d-1" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(ok.status).toBe(201);
    const posts = spy.mock.calls.filter((c) => (c[1] as RequestInit)?.method === "POST");
    expect(posts.map((c) => new URL(String(c[0])).pathname)).toEqual([`${SHIP}/dispatch`]);
    expect(JSON.parse(String((posts[0][1] as RequestInit).body))).toEqual({ need: { title: "y" }, driverId: "d-1" });
    const quote = await POST(req("/x", { method: "POST", body: { mode: "QUOTE", title: "x", driverId: "d-1" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(quote.status).toBe(400);
    answers[`POST ${SHIP}/dispatch`] = { status: 409, body: { message: "This driver is on another delivery" } };
    expect((await POST(req("/x", { method: "POST", body: { mode: "GO", title: "y", driverId: "d-1" } }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(409);
  });

  it("livreurs à affecter : la route du point, le refus du Core (opérateur) est relayé", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/shipments/drivers/route");
    own();
    answers[`GET ${SHIP}/dispatch/drivers`] = { status: 200, body: [{ id: "d-1", firstName: "Awa", availability: "AVAILABLE" }] };
    expect((await (await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) })).json()).data).toHaveLength(1);
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-9" }) })).status).toBe(403);
    answers[`GET ${SHIP}/dispatch/drivers`] = { status: 403, body: { message: "Your role does not allow this" } };
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(403);
  });

  it("candidatures : identifiant validé avant tout appel, lecture par la route du point", async () => {
    const R = await import("@/app/api/relay-points/[id]/shipments/[announcementId]/responses/route");
    own();
    expect((await R.GET(req("/x"), { params: Promise.resolve({ id: "p-1", announcementId: "../../admin" }) })).status).toBe(404);
    expect(seen.length).toBe(0);
    answers[`GET ${SHIP}/${AID}/responses`] = { status: 200, body: [{ subscriptionId: "s1" }] };
    expect((await (await R.GET(req("/x"), { params: Promise.resolve({ id: "p-1", announcementId: AID }) })).json()).data).toHaveLength(1);
    answers[`GET ${SHIP}/${AID}/responses`] = { status: 403, body: { message: "no" } };
    expect((await R.GET(req("/x"), { params: Promise.resolve({ id: "p-1", announcementId: AID }) })).status).toBe(403);
  });

  it("choix payé : seules les étapes challenge et confirm, route du point, réponse du Core relayée telle quelle", async () => {
    const S = await import("@/app/api/relay-points/[id]/shipments/[announcementId]/responses/[responseId]/selection/[step]/route");
    own();
    answers[`POST ${SHIP}/${AID}/responses/${RID}/selection/challenge`] = { status: 200, body: { intentId: "i1", paymentMode: "ESCROW", amount: 5000 } };
    expect((await S.POST(req("/x", { method: "POST", body: {} }), { params: Promise.resolve({ id: "p-1", announcementId: AID, responseId: RID, step: "annuler" }) })).status).toBe(404);
    const ok = await S.POST(req("/x", { method: "POST", body: {} }), { params: Promise.resolve({ id: "p-1", announcementId: AID, responseId: RID, step: "challenge" }) });
    expect(await ok.json()).toMatchObject({ intentId: "i1", amount: 5000 });
    answers[`POST ${SHIP}/${AID}/responses/${RID}/selection/confirm`] = { status: 422, body: { message: "code", code: "PICKUP_CODE_INVALID" } };
    const bad = await S.POST(req("/x", { method: "POST", body: { code: "0000" } }), { params: Promise.resolve({ id: "p-1", announcementId: AID, responseId: RID, step: "confirm" }) });
    expect(bad.status).toBe(422);
    expect((await bad.json()).code).toBe("PICKUP_CODE_INVALID");
  });
});

describe("portail Yowyob des espaces, organisations et agences", () => {
  it("vaut dev.yowyob.com sans aucune variable, et se distingue du portail de connexion", async () => {
    const { consoleUrl, DEFAULT_CONSOLE_URL } = await import("@/lib/server/sso/config");
    delete process.env.YOWYOB_CONSOLE_URL;
    expect(consoleUrl()).toBe("https://dev.yowyob.com");
    expect(DEFAULT_CONSOLE_URL).not.toContain("auth-dev");
  });

  it("la variable la remplace si elle est une adresse http(s) ; sinon l'adresse par défaut reste", async () => {
    const { consoleUrl } = await import("@/lib/server/sso/config");
    process.env.YOWYOB_CONSOLE_URL = "https://console.exemple.org/";
    expect(consoleUrl()).toBe("https://console.exemple.org");
    process.env.YOWYOB_CONSOLE_URL = "javascript:alert(1)";
    expect(consoleUrl()).toBe("https://dev.yowyob.com");
    process.env.YOWYOB_CONSOLE_URL = "pas une adresse";
    expect(consoleUrl()).toBe("https://dev.yowyob.com");
    delete process.env.YOWYOB_CONSOLE_URL;
  });

  it("la route d'état annonce l'adresse au navigateur", async () => {
    const { GET } = await import("@/app/api/auth/sso/status/route");
    delete process.env.YOWYOB_CONSOLE_URL;
    expect((await (await GET()).json()).consoleUrl).toBe("https://dev.yowyob.com");
  });
});
