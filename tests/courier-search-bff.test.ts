import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

/** Faux Core : on enregistre ce qu'il reçoit et on choisit ce qu'il répond, route par route. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string; body: string }[] = [];
let answers: Record<string, { status: number; body?: unknown; drop?: boolean }> = {};

const POINT = { id: "p-1", coreRelayPointId: "11111111-1111-4111-8111-111111111111", name: "Pharmacie", status: "APPROVED", isActive: true };
const BASE = "/api/v1/gofp/relay-point-profiles";
const SEARCH = "/api/v1/parcel-codes/couriers/search";
const COURIER = "44444444-4444-4444-8444-444444444444";
const DELIVERY = "33333333-3333-4333-8333-333333333333";
const MSG = "55555555-5555-4555-8555-555555555555";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization, body: raw });
      const a = answers[key] ?? { status: 404, body: { message: `inconnu ${key}` } };
      if (a.drop) { req.socket.destroy(); return; }
      res.writeHead(a.status, { "content-type": "application/json" });
      res.end(a.body === undefined ? "" : JSON.stringify(a.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { seen = []; answers = {}; answers[`GET ${BASE}/mine/all`] = { status: 200, body: [POINT] }; });

const req = (url: string, init: { method?: string; auth?: string | null; body?: unknown } = {}) =>
  new NextRequest(`http://app.test${url}`, {
    method: init.method ?? "GET",
    headers: { ...(init.auth === null ? {} : { authorization: init.auth ?? "Bearer tok" }), "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

describe("recherche du livreur suivant : GET /api/relay-points/{id}/couriers/search", () => {
  const call = async (id: string, qs: string, auth: string | null = "Bearer tok") => {
    const { GET } = await import("@/app/api/relay-points/[id]/couriers/search/route");
    return GET(req(`/x${qs}`, { auth }), { params: Promise.resolve({ id }) });
  };

  it("cherche pour CE point (id du Core), texte encodé, jeton transmis, jamais en cache", async () => {
    answers[`GET ${SEARCH}`] = { status: 200, body: [{ userId: COURIER, displayName: "Paul M.", photoUrl: "https://img.test/p.jpg", availability: "AVAILABLE", rating: 4.5 }] };
    const res = await call("p-1", "?q=Paul%20%26%20Co");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual([{ userId: COURIER, displayName: "Paul M.", photoUrl: "https://img.test/p.jpg", availability: "AVAILABLE", rating: 4.5 }]);
    const core = seen.find((s) => s.url.startsWith(SEARCH))!;
    expect(core.url).toBe(`${SEARCH}?relayPointId=${POINT.coreRelayPointId}&q=Paul%20%26%20Co`);
    expect(core.auth).toBe("Bearer tok");
  });

  it("la réponse est réduite aux champs permis : téléphone, e-mail et autres champs du Core ne passent jamais ; photo non https écartée", async () => {
    answers[`GET ${SEARCH}`] = { status: 200, body: [
      { userId: COURIER, displayName: "Paul M.", photoUrl: "javascript:alert(1)", availability: "PAUSED", rating: null, phone: "+237600000000", email: "p@x.cm", core_user_id: "secret" },
      { userId: "pas-un-uuid", displayName: "Fantôme" },
    ] };
    const text = await (await call("p-1", "?q=Paul")).text();
    expect(text).not.toContain("237600000000");
    expect(text).not.toContain("p@x.cm");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("javascript");
    expect(text).not.toContain("Fantôme");
    expect(JSON.parse(text)).toEqual([{ userId: COURIER, displayName: "Paul M.", photoUrl: null, availability: "PAUSED", rating: null }]);
  });

  it("le numéro complet est relayé tel quel (le Core décide), aucun résultat = liste vide 200", async () => {
    answers[`GET ${SEARCH}`] = { status: 200, body: [] };
    const res = await call("p-1", `?q=${encodeURIComponent("+237 6 99 00 11 22")}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(decodeURIComponent(seen.find((s) => s.url.startsWith(SEARCH))!.url)).toContain("q=+237 6 99 00 11 22");
  });

  it("400 SEARCH_TOO_SHORT du Core relayé avec son code", async () => {
    answers[`GET ${SEARCH}`] = { status: 400, body: { code: "SEARCH_TOO_SHORT", message: "Tapez au moins 3 caractères" } };
    const res = await call("p-1", "?q=Pa");
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("SEARCH_TOO_SHORT");
  });

  it("refus du Core (identité, permission) gardent statut et code ; panne = 502", async () => {
    answers[`GET ${SEARCH}`] = { status: 403, body: { code: "IDENTITY_REQUIRED", scope: "RELAY_OPS", message: "x" } };
    const denied = await call("p-1", "?q=Paul");
    expect([denied.status, (await denied.json()).code]).toEqual([403, "IDENTITY_REQUIRED"]);
    answers[`GET ${SEARCH}`] = { status: 200, drop: true };
    expect((await call("p-1", "?q=Paul")).status).toBe(502);
  });

  it("point qui n'est pas au propriétaire : 403 ; sans jeton : 401 ; texte trop long : 400 ; rien n'est appelé", async () => {
    expect((await call("p-9", "?q=Paul")).status).toBe(403);
    expect((await call("p-1", "?q=Paul", null)).status).toBe(401);
    expect((await call("p-1", `?q=${"a".repeat(65)}`)).status).toBe(400);
    expect(seen.some((s) => s.url.startsWith(SEARCH))).toBe(false);
  });
});

describe("code de sortie : le livreur choisi par la recherche part dans toUserId", () => {
  it("POST send avec kind EXIT, l'identifiant du résultat et le point d'origine ; un identifiant tapé à la main (non UUID) est refusé", async () => {
    const { POST } = await import("@/app/api/parcels/[parcelId]/send-code/route");
    answers[`POST /api/v1/parcel-codes/${DELIVERY}/send`] = { status: 200, body: { messageId: MSG, deliveryId: DELIVERY, with: COURIER, kind: "EXIT" } };
    const ctx = { params: Promise.resolve({ parcelId: DELIVERY }) };
    const res = await POST(req("/x", { method: "POST", body: { kind: "EXIT", toUserId: COURIER, relayPointId: "p-1", remoteAcknowledged: true } }), ctx);
    expect(res.status).toBe(201);
    expect(JSON.parse(seen.find((s) => s.method === "POST")!.body)).toEqual({ kind: "EXIT", toUserId: COURIER, fromRelayPointId: POINT.coreRelayPointId, remoteAcknowledged: true });
    seen = [];
    const bad = await POST(req("/x", { method: "POST", body: { kind: "EXIT", toUserId: "Paul M.", relayPointId: "p-1", remoteAcknowledged: true } }), ctx);
    expect(bad.status).toBe(400);
    expect(seen.some((s) => s.url.includes("/send"))).toBe(false);
  });
});

describe("messagerie : l'avertissement CONTENT_MASKED de la réponse à l'envoi arrive à l'écran", () => {
  it("le BFF relaie la réponse du Core avec son warning, sans rien ajouter", async () => {
    const { POST } = await import("@/app/api/parcels/[parcelId]/messages/route");
    answers[`POST /api/v1/chat/PARCEL/${DELIVERY}/messages`] = { status: 201, body: { id: MSG, kind: "TEXT", content: "Le code est ••••••", warning: "CONTENT_MASKED" } };
    const res = await POST(req(`/x?with=${COURIER}`, { method: "POST", body: { content: "Le code est 123456" } }), { params: Promise.resolve({ parcelId: DELIVERY }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: MSG, warning: "CONTENT_MASKED" });
  });
});
