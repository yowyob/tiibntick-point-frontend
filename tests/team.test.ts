import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { can, canSee, holds } from "@/lib/place";
import type { Place } from "@/types/team";

/** Faux Core : on enregistre ce qu'il reçoit et on choisit ce qu'il répond, route par route. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string; body: string }[] = [];
let answers: Record<string, { status: number; body?: unknown }> = {};

const MINE = { id: "p-1", coreRelayPointId: "r-1", name: "Pharmacie du Carrefour", status: "APPROVED", isActive: true };
const BASE = "/api/v1/gofp/relay-point-profiles";
const TEAM = `${BASE}/mine/team`;
const M = "11111111-2222-3333-4444-555555555555";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization, body: Buffer.concat(chunks).toString() });
      const answer = answers[key] ?? { status: 404, body: { message: `inconnu ${key}` } };
      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(answer.body === undefined ? "" : JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => { seen = []; answers = {}; });
afterEach(() => vi.restoreAllMocks());

const req = (url: string, init: { method?: string; auth?: string | null; body?: unknown } = {}) =>
  new NextRequest(`http://app.test${url}`, {
    method: init.method ?? "GET",
    headers: { ...(init.auth === null ? {} : { authorization: init.auth ?? "Bearer tok" }), "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
const own = () => {
  answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
  answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
};
const place = (permissions: string[], owner = false): Place => ({ relayPointId: "p-1", owner, roles: [], permissions });

describe("place : ce que l'appelant voit dans la navigation", () => {
  it("holds : la permission exacte, sa ressource entière ou tout ; rien d'autre", () => {
    expect(holds(["relay-point:read"], "relay-point:read")).toBe(true);
    expect(holds(["relay-point:*"], "relay-point:manage")).toBe(true);
    expect(holds(["*"], "relay-point-team:manage")).toBe(true);
    expect(holds(["relay-point:read"], "relay-point:manage")).toBe(false);
    // une ressource qui commence pareil n'est pas la même ressource
    expect(holds(["relay-point-fleet:*"], "relay-point:read")).toBe(false);
  });

  it("un opérateur voit le comptoir, pas la flotte ni l'équipe ; un chauffeur voit la flotte seulement", () => {
    const operator = place(["relay-point:read", "relay-point-shipment:create", "hub:search"]);
    expect(["stock", "expected", "hours", "pricing", "shipments"].every((v) => canSee(operator, v))).toBe(true);
    expect(["fleet", "team"].some((v) => canSee(operator, v))).toBe(false);
    // il crée les envois mais ne choisit ni ne paie le livreur
    expect(can(operator, "relay-point-shipment:create")).toBe(true);
    expect(can(operator, "relay-point-shipment:select")).toBe(false);
    const driver = place(["relay-point-fleet:read"]);
    expect(canSee(driver, "fleet")).toBe(true);
    expect(["stock", "team", "pricing", "shipments"].some((v) => canSee(driver, v))).toBe(false);
  });

  it("le propriétaire voit tout, y compris les envois ; sans réponse du Core rien n'est masqué", () => {
    const owner = place(["relay-point:read", "relay-point-fleet:read", "relay-point-team:read", "relay-point-shipment:create", "relay-point-shipment:select"], true);
    expect(["stock", "fleet", "team", "shipments"].every((v) => canSee(owner, v))).toBe(true);
    expect(canSee(null, "team")).toBe(true);
    expect(can(null, "relay-point-team:manage")).toBe(true);
    expect(can(place(["relay-point-team:read"]), "relay-point-team:manage")).toBe(false);
  });
});

describe("équipe : routes du BFF vers le Core", () => {
  it("403 pour un point étranger, 409 pour un autre point, 401 sans jeton ; rien n'est relayé", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/team/route");
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
    expect((await GET(req("/x"), { params: Promise.resolve({ id: "p-9" }) })).status).toBe(403);
    expect((await GET(req("/x", { auth: null }), { params: Promise.resolve({ id: "p-1" }) })).status).toBe(401);
    expect(seen.some((s) => s.url.includes("/team"))).toBe(false);
  });

  it("liste : jeton transmis, résultat du Core renvoyé", async () => {
    const { GET } = await import("@/app/api/relay-points/[id]/team/route");
    own();
    answers[`GET ${TEAM}`] = { status: 200, body: [{ id: M, roleCode: "RELAY_OPERATOR" }] };
    const res = await GET(req("/x"), { params: Promise.resolve({ id: "p-1" }) });
    expect((await res.json()).data).toHaveLength(1);
    expect(seen.find((s) => s.url === TEAM)?.auth).toBe("Bearer tok");
  });

  it("ajout : seuls les champs d'un membre passent (pas de point, d'agence ni de rôle libre ajouté par le BFF)", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/team/route");
    own();
    answers[`POST ${TEAM}`] = { status: 201, body: { id: M } };
    const res = await POST(req("/x", { method: "POST", body: { email: "a@b.cm", roleCode: "RELAY_OPERATOR", agencyId: "x", relayPointId: "y", tenantId: "z" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(201);
    const sent = JSON.parse(seen.find((s) => s.method === "POST" && s.url === TEAM)!.body);
    expect(Object.keys(sent).sort()).toEqual(["contractType", "driverId", "email", "roleCode"].filter((k) => k in sent || k === "email" || k === "roleCode").sort());
    expect(sent.agencyId).toBeUndefined();
    expect(sent.relayPointId).toBeUndefined();
  });

  it("le refus du Core est relayé avec son code (gestionnaire qui nomme un gestionnaire, compte inconnu)", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/team/route");
    own();
    answers[`POST ${TEAM}`] = { status: 403, body: { message: "Only the owner", code: "TEAM_FORBIDDEN" } };
    const res = await POST(req("/x", { method: "POST", body: { email: "a@b.cm", roleCode: "RELAY_POINT_MANAGER" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("TEAM_FORBIDDEN");
    answers[`POST ${TEAM}`] = { status: 404, body: { message: "unknown", code: "USER_NOT_FOUND" } };
    const unknown = await POST(req("/x", { method: "POST", body: { email: "x@y.cm", roleCode: "RELAY_OPERATOR" } }), { params: Promise.resolve({ id: "p-1" }) });
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).code).toBe("USER_NOT_FOUND");
  });

  it("actions : liste blanche (revoke, role), identifiant validé, retrait 204 du Core sans corps", async () => {
    const { POST } = await import("@/app/api/relay-points/[id]/team/[memberId]/[action]/route");
    own();
    expect((await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", memberId: M, action: "../../admin" }) })).status).toBe(404);
    expect((await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", memberId: "pas-un-uuid", action: "revoke" }) })).status).toBe(404);
    expect(seen.length).toBe(0);
    answers[`POST ${TEAM}/${M}/revoke`] = { status: 204 };
    const res = await POST(req("/x", { method: "POST" }), { params: Promise.resolve({ id: "p-1", memberId: M, action: "revoke" }) });
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    answers[`POST ${TEAM}/${M}/role`] = { status: 200, body: { id: M, roleCode: "RELAY_POINT_DRIVER" } };
    const role = await POST(req("/x", { method: "POST", body: { roleCode: "RELAY_POINT_DRIVER", contractType: "PERMANENT", extra: 1 } }), { params: Promise.resolve({ id: "p-1", memberId: M, action: "role" }) });
    expect(role.status).toBe(200);
    expect(JSON.parse(seen.find((s) => s.url === `${TEAM}/${M}/role`)!.body)).toEqual({ roleCode: "RELAY_POINT_DRIVER", contractType: "PERMANENT" });
  });

  it("place : 401 sans jeton, null quand le Core n'a pas de point (404), la place sinon", async () => {
    const { GET } = await import("@/app/api/me/place/route");
    expect((await GET(req("/x", { auth: null }))).status).toBe(401);
    expect((await (await GET(req("/x"))).json()).data).toBeNull();
    answers[`GET ${BASE}/mine/place`] = { status: 200, body: { relayPointId: "p-1", owner: false, roles: ["RELAY_OPERATOR"], permissions: ["relay-point:read"] } };
    expect((await (await GET(req("/x"))).json()).data.roles).toEqual(["RELAY_OPERATOR"]);
  });
});
