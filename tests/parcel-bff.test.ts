import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

/** Faux Core : on enregistre ce qu'il reçoit et on choisit ce qu'il répond, route par route. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string; body: string }[] = [];
let answers: Record<string, { status: number; body?: unknown; headers?: Record<string, string>; raw?: string; drop?: boolean }> = {};

const POINT = { id: "p-1", coreRelayPointId: "11111111-1111-4111-8111-111111111111", name: "Pharmacie", status: "APPROVED", isActive: true };
const BASE = "/api/v1/gofp/relay-point-profiles";
const PACKET = "22222222-2222-4222-8222-222222222222";
const DELIVERY = "33333333-3333-4333-8333-333333333333";
const COURIER = "44444444-4444-4444-8444-444444444444";
const MSG = "55555555-5555-4555-8555-555555555555";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization, body: raw });
      const a = answers[key] ?? { status: 404, body: { message: `inconnu ${key}` } };
      if (a.drop) { req.socket.destroy(); return; } // le Core coupe la connexion sans répondre
      res.writeHead(a.status, { "content-type": a.raw ? "text/event-stream" : "application/json", ...(a.headers ?? {}) });
      res.end(a.raw ?? (a.body === undefined ? "" : JSON.stringify(a.body)));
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

describe("codes du guichet : GET /api/relay-points/{id}/handover-codes", () => {
  const call = async (id: string, qs: string, auth: string | null = "Bearer tok") => {
    const { GET } = await import("@/app/api/relay-points/[id]/handover-codes/route");
    return GET(req(`/x${qs}`, { auth }), { params: Promise.resolve({ id }) });
  };

  it("lit les codes du Core pour CE point (id du Core) et ce colis, jeton transmis, jamais en cache", async () => {
    answers["GET /api/relay-handovers/codes"] = { status: 200, body: { deliveryId: DELIVERY, status: "IN_TRANSIT", depositCode: "123456", exitCode: null } };
    const res = await call("p-1", `?packetId=${PACKET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toMatchObject({ depositCode: "123456", exitCode: null });
    const core = seen.find((s) => s.url.startsWith("/api/relay-handovers/codes"))!;
    expect(core.url).toBe(`/api/relay-handovers/codes?relayPointId=${POINT.coreRelayPointId}&packetId=${PACKET}&issue=false`);
    expect(core.method).toBe("GET");
    expect(core.auth).toBe("Bearer tok");
  });

  it("la lecture n'écrit jamais : `issue=false` est toujours envoyé au Core, même si l'appelant ne le demande pas", async () => {
    answers["GET /api/relay-handovers/codes"] = { status: 200, body: { deliveryId: DELIVERY, status: "IN_TRANSIT", depositCode: null, exitCode: null, issuedNow: false } };
    const res = await call("p-1", `?packetId=${PACKET}&issue=true`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ depositCode: null, issuedNow: false });
    expect(seen.filter((s) => s.url.startsWith("/api/relay-handovers/codes")).map((s) => s.url)).toEqual([`/api/relay-handovers/codes?relayPointId=${POINT.coreRelayPointId}&packetId=${PACKET}&issue=false`]);
  });

  it("l'émission est un POST explicite vers le Core : jeton transmis, jamais en cache, `issuedNow` rendu tel quel", async () => {
    answers["POST /api/relay-handovers/codes"] = { status: 200, body: { deliveryId: DELIVERY, status: "IN_TRANSIT", depositCode: "123456", exitCode: null, issuedNow: true } };
    const { POST } = await import("@/app/api/relay-points/[id]/handover-codes/route");
    const res = await POST(req(`/x?packetId=${PACKET}`, { method: "POST" }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toMatchObject({ depositCode: "123456", issuedNow: true });
    const core = seen.find((s) => s.url.startsWith("/api/relay-handovers/codes"))!;
    expect(core.method).toBe("POST");
    expect(core.url).toBe(`/api/relay-handovers/codes?relayPointId=${POINT.coreRelayPointId}&packetId=${PACKET}`);
    expect(core.auth).toBe("Bearer tok");
  });

  it("POST : point d'un autre propriétaire 403, sans jeton 401, colis mal formé 400, et le Core n'est pas appelé", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/handover-codes/route");
    const post = (id: string, qs: string, auth: string | null = "Bearer tok") => POST(req(`/x${qs}`, { method: "POST", auth }), { params: Promise.resolve({ id }) });
    expect((await post("p-9", `?packetId=${PACKET}`)).status).toBe(403);
    expect((await post("p-1", `?packetId=${PACKET}`, null)).status).toBe(401);
    expect((await post("p-1", "?packetId=nope")).status).toBe(400);
    expect(seen.some((s) => s.method === "POST")).toBe(false);
  });

  it("POST : un refus du Core garde son code (identité requise)", async () => {
    answers["POST /api/relay-handovers/codes"] = { status: 403, body: { code: "IDENTITY_REQUIRED", message: "Identité", scope: "RELAY_OPS" } };
    const { POST } = await import("@/app/api/relay-points/[id]/handover-codes/route");
    const res = await POST(req(`/x?packetId=${PACKET}`, { method: "POST" }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" });
  });

  it("un point qui n'est pas au propriétaire : 403 sans appeler le Core ; sans jeton : 401 ; colis mal formé : 400", async () => {
    expect((await call("p-9", `?packetId=${PACKET}`)).status).toBe(403);
    expect((await call("p-1", `?packetId=${PACKET}`, null)).status).toBe(401);
    expect((await call("p-1", "?packetId=../../admin")).status).toBe(400);
    expect(seen.some((s) => s.url.includes("relay-handovers"))).toBe(false);
  });

  it("les refus du Core gardent leur code : IDENTITY_REQUIRED (RELAY_OPS) et permission manquante", async () => {
    answers["GET /api/relay-handovers/codes"] = { status: 403, body: { code: "IDENTITY_REQUIRED", message: "Identité", scope: "RELAY_OPS" } };
    const res = await call("p-1", `?packetId=${PACKET}`);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" });
  });
});

describe("fin de garde et rappels : GET /api/relay-points/{id}/storage et /mine/storage", () => {
  const ITEM = { deposit: { id: "d-1", packetId: PACKET, relayPointId: POINT.coreRelayPointId, status: "DELIVERED", createdAt: "2026-12-20T10:00:00Z" }, deliveryStatus: "AT_RELAY_HUB", storageEndsAt: "2026-12-27T10:00:00Z", storageDays: 7, storageState: "RUNNING", reminders: [{ kind: "EARLY_1", scheduledAt: "2026-12-21T10:00:00Z", sent: true, sentAt: null }] };

  it("un point : route Core du point (id du Core), jeton transmis, no-store, liste rendue telle quelle", async () => {
    answers[`GET /api/relay-deposits/relay-point/${POINT.coreRelayPointId}/storage`] = { status: 200, body: [ITEM] };
    const { GET } = await import("@/app/api/relay-points/[id]/storage/route");
    const res = await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual([ITEM]);
    const core = seen.find((s) => s.url.endsWith("/storage"))!;
    expect(core.auth).toBe("Bearer tok");
  });

  it("un point qui n'est pas au propriétaire : 403 sans appeler le Core ; sans jeton : 401 ; refus du Core (403) relayé", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/storage/route");
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-9" }) })).status).toBe(403);
    expect((await GET(req("/x", { auth: null }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(401);
    expect(seen.some((s) => s.url.includes("/storage"))).toBe(false);
    answers[`GET /api/relay-deposits/relay-point/${POINT.coreRelayPointId}/storage`] = { status: 403, body: { message: "interdit" } };
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(403);
  });

  it("tous mes points : route Core `mine/storage`, liste vide si le Core ne renvoie rien, 401 sans jeton", async () => {
    const { GET } = await import("@/app/api/relay-points/mine/storage/route");
    answers["GET /api/relay-deposits/mine/storage"] = { status: 200, body: [ITEM, { ...ITEM, storageState: "NONE", storageEndsAt: null, storageDays: null, reminders: [] }] };
    const res = await GET(req("/x"));
    expect(res.status).toBe(200);
    expect((await res.json()).length).toBe(2);
    expect((await GET(req("/x", { auth: null }))).status).toBe(401);
    answers["GET /api/relay-deposits/mine/storage"] = { status: 204 };
    expect(await (await GET(req("/x"))).json()).toEqual([]);
  });
});

describe("messagerie du colis et codes reçus", () => {
  it("parties : id validé, jeton transmis, no-store", async () => {
    const { GET } = await import("@/app/api/parcels/[parcelId]/parties/route");
    answers[`GET /api/v1/parcel-codes/${PACKET}/parties`] = { status: 200, body: { deliveryId: DELIVERY, needId: PACKET, status: "IN_TRANSIT", myRoles: ["RELAY"], others: [{ key: COURIER, role: "FREELANCER", name: "Paul" }] } };
    const res = await GET(req("/x"), { params: Promise.resolve({ parcelId: PACKET }) });
    expect((await res.json()).others[0].key).toBe(COURIER);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect((await GET(req("/x"), { params: Promise.resolve({ parcelId: "pas-un-uuid" }) })).status).toBe(400);
    expect((await GET(req("/x", { auth: null }), { params: Promise.resolve({ parcelId: PACKET }) })).status).toBe(401);
  });

  it("messages : lecture et envoi par PAIRE (with), contexte PARCEL, rien d'autre ne passe", async () => {
    const { GET, POST } = await import("@/app/api/parcels/[parcelId]/messages/route");
    answers[`GET /api/v1/chat/PARCEL/${DELIVERY}/messages`] = { status: 200, body: [{ id: MSG, kind: "CODE", content: "[code]" }] };
    answers[`POST /api/v1/chat/PARCEL/${DELIVERY}/messages`] = { status: 201, body: { id: MSG, kind: "TEXT", content: "Bonjour" } };
    expect((await GET(req(`/x?with=${COURIER}`), { params: Promise.resolve({ parcelId: DELIVERY }) })).status).toBe(200);
    const post = await POST(req(`/x?with=${COURIER}`, { method: "POST", body: { content: "Bonjour", senderId: "pirate", kind: "SYSTEM" } }), { params: Promise.resolve({ parcelId: DELIVERY }) });
    expect(post.status).toBe(201);
    const sent = seen.filter((s) => s.method === "POST")[0];
    expect(sent.url).toBe(`/api/v1/chat/PARCEL/${DELIVERY}/messages?with=${COURIER}`);
    expect(JSON.parse(sent.body)).toEqual({ content: "Bonjour" });
    expect((await GET(req("/x?with=n-importe-quoi"), { params: Promise.resolve({ parcelId: DELIVERY }) })).status).toBe(400);
  });

  it("révélation d'un code : no-store, état DONE sans code relayé tel quel, id validé", async () => {
    const { GET } = await import("@/app/api/parcels/code-messages/[messageId]/route");
    answers[`GET /api/v1/parcel-codes/messages/${MSG}`] = { status: 200, body: { messageId: MSG, deliveryId: DELIVERY, kind: "DELIVERY", state: "OPEN", code: "123456" } };
    const open = await GET(req("/x"), { params: Promise.resolve({ messageId: MSG }) });
    expect(open.headers.get("cache-control")).toContain("no-store");
    expect(await open.json()).toMatchObject({ state: "OPEN", code: "123456" });
    answers[`GET /api/v1/parcel-codes/messages/${MSG}`] = { status: 200, body: { messageId: MSG, deliveryId: DELIVERY, kind: "DELIVERY", state: "DONE", code: null } };
    expect((await (await GET(req("/x"), { params: Promise.resolve({ messageId: MSG }) })).json()).code).toBeNull();
    expect((await GET(req("/x"), { params: Promise.resolve({ messageId: "x" }) })).status).toBe(400);
  });

  it("flux en direct : le flux du Core est repassé, un refus du Core garde son statut", async () => {
    const { GET } = await import("@/app/api/parcels/[parcelId]/stream/route");
    answers[`GET /api/v1/chat/PARCEL/${DELIVERY}/stream`] = { status: 200, raw: `event: message\ndata: {"type":"message","message":{"id":"${MSG}"}}\n\n` };
    const res = await GET(req(`/x?with=${COURIER}`), { params: Promise.resolve({ parcelId: DELIVERY }) });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(await res.text()).toContain(MSG);
    answers[`GET /api/v1/chat/PARCEL/${DELIVERY}/stream`] = { status: 403, body: { message: "interdit" } };
    expect((await GET(req(`/x?with=${COURIER}`), { params: Promise.resolve({ parcelId: DELIVERY }) })).status).toBe(403);
  });
});

describe("envoi d'un code par le guichet", () => {
  const call = async (body: unknown) => {
    const { POST } = await import("@/app/api/parcels/[parcelId]/send-code/route");
    return POST(req("/x", { method: "POST", body }), { params: Promise.resolve({ parcelId: PACKET }) });
  };
  const ok = { kind: "DEPOSIT", toUserId: COURIER, relayPointId: "p-1", remoteAcknowledged: true };

  it("transmet kind, destinataire, point d'origine (id du Core) et l'avertissement confirmé", async () => {
    answers[`POST /api/v1/parcel-codes/${PACKET}/send`] = { status: 200, body: { messageId: MSG, deliveryId: DELIVERY, with: COURIER, kind: "DEPOSIT" } };
    const res = await call(ok);
    expect(res.status).toBe(201);
    expect(JSON.parse(seen.find((s) => s.method === "POST")!.body)).toEqual({ kind: "DEPOSIT", toUserId: COURIER, fromRelayPointId: POINT.coreRelayPointId, remoteAcknowledged: true });
  });

  it("l'avertissement non confirmé part tel quel (false) : le Core répond 409 REMOTE_SEND_NOT_ACKNOWLEDGED, relayé", async () => {
    answers[`POST /api/v1/parcel-codes/${PACKET}/send`] = { status: 409, body: { code: "REMOTE_SEND_NOT_ACKNOWLEDGED", message: "non confirmé" } };
    const res = await call({ ...ok, remoteAcknowledged: false });
    expect(JSON.parse(seen.find((s) => s.method === "POST")!.body).remoteAcknowledged).toBe(false);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("REMOTE_SEND_NOT_ACKNOWLEDGED");
  });

  it("refuse un genre de code qui n'est pas celui du guichet (pas de PICKUP/DELIVERY), un destinataire mal formé, un point étranger", async () => {
    expect((await call({ ...ok, kind: "PICKUP" })).status).toBe(400);
    expect((await call({ ...ok, kind: "DELIVERY" })).status).toBe(400);
    expect((await call({ ...ok, toUserId: "moi" })).status).toBe(400);
    expect((await call({ ...ok, relayPointId: "p-9" })).status).toBe(403);
    expect(seen.some((s) => s.url.includes("/send"))).toBe(false);
  });

  it("les refus WRONG_CODE_RECIPIENT, RELAY_STEP_NOT_AVAILABLE et STEP_ALREADY_DONE gardent leur code", async () => {
    for (const [status, code] of [[403, "WRONG_CODE_RECIPIENT"], [409, "RELAY_STEP_NOT_AVAILABLE"], [409, "STEP_ALREADY_DONE"], [409, "PARCEL_WITHOUT_NEED"], [404, "PARCEL_NOT_FOUND"]] as const) {
      answers[`POST /api/v1/parcel-codes/${PACKET}/send`] = { status, body: { code, message: "x" } };
      const res = await call(ok);
      expect([res.status, (await res.json()).code]).toEqual([status, code]);
    }
  });
});

describe("remise au destinataire : le refus du Core garde son statut et son code", () => {
  const call = async (otp = "123456") => {
    const { POST } = await import("@/app/api/handovers/pickup/route");
    return POST(req("/x", { method: "POST", body: { trackingNumber: PACKET, relayPointId: "p-1", recipientOtp: otp } }));
  };
  const deposits = () => { answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [{ id: "dep-1", packetId: PACKET, relayPointId: "p-1", status: "DELIVERED", createdAt: "2026-12-24T10:00:00Z" }] }; };

  it("transmet le jeton à la liste ET au retrait (avant : aucun jeton), code dans le corps (jamais dans l'URL), et remet", async () => {
    deposits();
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status: 200, body: { id: "dep-1", packetId: PACKET, relayPointId: "p-1", status: "RETRIEVED", createdAt: "2026-12-24T10:00:00Z", retrievedAt: "2026-12-24T11:00:00Z" } };
    expect((await call()).status).toBe(200);
    expect(seen.every((s) => s.auth === "Bearer tok")).toBe(true);
    const patch = seen.find((s) => s.method === "PATCH")!;
    expect(patch.url).toBe("/api/relay-deposits/dep-1/retrieve"); // never the code in the URL
    expect(JSON.parse(patch.body ?? "{}")).toEqual({ otpCode: "123456" });
  });

  it.each([
    [400, "INVALID_HANDOVER_CODE"], [409, "NOT_DESTINATION_RELAY"], [403, "IDENTITY_REQUIRED"], [422, "PICKUP_CODE_INVALID"], [409, "ALREADY_RETRIEVED"],
  ])("%i %s relayé tel quel", async (status, code) => {
    deposits();
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status, body: { code, message: "refus" } };
    const res = await call();
    expect([res.status, (await res.json()).code]).toEqual([status, code]);
  });

  it("429 HANDOVER_CODE_BLOCKED : le délai du Core (en-tête ou corps) arrive à l'écran, jamais de nouvel essai côté serveur", async () => {
    deposits();
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status: 429, headers: { "retry-after": "540" }, body: { code: "HANDOVER_CODE_BLOCKED", message: "bloqué" } };
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "HANDOVER_CODE_BLOCKED", retryAfterSeconds: 540 });
    expect(seen.filter((s) => s.method === "PATCH")).toHaveLength(1);
  });
});

describe("jamais de rejeu d'une écriture, correction des défauts de la revue", () => {
  it("une lecture coupée est rejouée une fois ; une écriture (retrait avec code, envoi de code, message) ne l'est JAMAIS", async () => {
    // lecture : GET des dépôts coupé deux fois → 2 tentatives exactement (la 2e est le rejeu permis), puis échec 502
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, drop: true, body: [] };
    const { POST: pickup } = await import("@/app/api/handovers/pickup/route");
    const r1 = await pickup(req("/x", { method: "POST", body: { trackingNumber: PACKET, relayPointId: "p-1", recipientOtp: "123456" } }));
    expect(r1.status).toBe(502);
    expect(seen.filter((s) => s.method === "GET")).toHaveLength(2);

    // écritures : une seule tentative qui atteint le Core, même si la connexion tombe
    seen = [];
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [{ id: "dep-1", packetId: PACKET, relayPointId: "p-1", status: "DELIVERED", createdAt: "2026-12-24T10:00:00Z" }] };
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status: 200, drop: true };
    expect((await pickup(req("/x", { method: "POST", body: { trackingNumber: PACKET, relayPointId: "p-1", recipientOtp: "123456" } }))).status).toBe(502);
    expect(seen.filter((s) => s.method === "PATCH")).toHaveLength(1);

    seen = [];
    answers[`POST /api/v1/parcel-codes/${DELIVERY}/send`] = { status: 201, drop: true };
    const { POST: send } = await import("@/app/api/parcels/[parcelId]/send-code/route");
    const r2 = await send(req("/x", { method: "POST", body: { kind: "EXIT", toUserId: COURIER, relayPointId: "p-1", remoteAcknowledged: true } }), { params: Promise.resolve({ parcelId: DELIVERY }) });
    expect(r2.status).toBe(502);
    expect(seen.filter((s) => s.method === "POST")).toHaveLength(1);

    seen = [];
    answers[`POST /api/v1/chat/PARCEL/${DELIVERY}/messages`] = { status: 201, drop: true };
    const { POST: post } = await import("@/app/api/parcels/[parcelId]/messages/route");
    await post(req(`/x?with=${COURIER}`, { method: "POST", body: { content: "Bonjour" } }), { params: Promise.resolve({ parcelId: DELIVERY }) });
    expect(seen.filter((s) => s.method === "POST")).toHaveLength(1);
  });

  it("429 : le Retry-After est aussi posé en en-tête de la réponse du BFF, avec le délai dans le corps", async () => {
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [{ id: "dep-1", packetId: PACKET, relayPointId: "p-1", status: "DELIVERED", createdAt: "2026-12-24T10:00:00Z" }] };
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status: 429, headers: { "retry-after": "300" }, body: { code: "HANDOVER_CODE_BLOCKED", message: "bloqué", retryAfterSeconds: 300 } };
    const { POST } = await import("@/app/api/handovers/pickup/route");
    const res = await POST(req("/x", { method: "POST", body: { trackingNumber: PACKET, relayPointId: "p-1", recipientOtp: "123456" } }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("300");
    expect((await res.json()).retryAfterSeconds).toBe(300);
  });

  it("403 IDENTITY_REQUIRED : le périmètre (scope) du Core arrive à l'écran", async () => {
    answers["GET /api/relay-deposits/relay-point/p-1"] = { status: 200, body: [{ id: "dep-1", packetId: PACKET, relayPointId: "p-1", status: "DELIVERED", createdAt: "2026-12-24T10:00:00Z" }] };
    answers["PATCH /api/relay-deposits/dep-1/retrieve"] = { status: 403, body: { code: "IDENTITY_REQUIRED", scope: "RELAY_OPS", message: "x" } };
    const { POST } = await import("@/app/api/handovers/pickup/route");
    const res = await POST(req("/x", { method: "POST", body: { trackingNumber: PACKET, relayPointId: "p-1", recipientOtp: "123456" } }));
    expect(await res.json()).toMatchObject({ code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" });
  });

  it("dépôt sans session : 401 sans appeler le Core ; refus d'un point étranger sur les codes : 403 jamais mis en cache", async () => {
    const { POST } = await import("@/app/api/handovers/deposit/route");
    const res = await POST(req("/x", { method: "POST", auth: null, body: { trackingNumber: DELIVERY, relayPointId: "p-1", driverId: COURIER } }));
    expect(res.status).toBe(401);
    expect(seen).toHaveLength(0);
    const { GET } = await import("@/app/api/relay-points/[id]/handover-codes/route");
    const denied = await GET(req(`/x?packetId=${PACKET}`), { params: Promise.resolve({ id: "autre-point" }) });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("cache-control")).toContain("no-store");
  });
});
