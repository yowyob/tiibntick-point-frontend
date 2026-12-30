import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

/** Faux Core : on enregistre ce qu'il reçoit (corps compris) et on choisit ce qu'il répond. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string; type?: string; body: string }[] = [];
let answers: Record<string, { status: number; body?: unknown; headers?: Record<string, string> }> = {};

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization, type: req.headers["content-type"], body: raw });
      const a = answers[key] ?? { status: 404, body: { message: `inconnu ${key}` } };
      res.writeHead(a.status, { "content-type": "application/json", ...(a.headers ?? {}) });
      res.end(a.body === undefined ? "" : JSON.stringify(a.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { seen = []; answers = {}; });

const req = (url: string, init: { method?: string; auth?: string | null; body?: unknown; form?: FormData } = {}) =>
  new NextRequest(`http://app.test${url}`, {
    method: init.method ?? "GET",
    headers: { ...(init.auth === null ? {} : { authorization: init.auth ?? "Bearer tok" }), ...(init.form ? {} : { "content-type": "application/json" }) },
    body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
  });

describe("statut du compte : relais du BFF", () => {
  it("GET /api/me/account relaie /api/v1/users/me avec le jeton, en no-store", async () => {
    const { GET } = await import("@/app/api/me/account/route");
    answers["GET /api/v1/users/me"] = { status: 200, body: { userId: "u1", status: "ACTIVE" } };
    const res = await GET(req("/api/me/account"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toMatchObject({ userId: "u1" });
    expect(seen[0].auth).toBe("Bearer tok");
    expect((await GET(req("/x", { auth: null }))).status).toBe(401);
  });

  it("un compte banni : le refus 403 garde son code, son motif et sa fin pour l'écran", async () => {
    const { coreFetch, coreErrorResponse } = await import("@/lib/bff/coreBackend");
    answers["GET /api/v1/x"] = { status: 403, body: { code: "ACCOUNT_SUSPENDED", message: "Compte suspendu", reason: "Retards", until: "2027-01-05T10:00:00Z", secret: "ne passe pas", support: "/support" } };
    const res = (await coreFetch("/api/v1/x").catch(coreErrorResponse)) as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: "ACCOUNT_SUSPENDED", message: "Compte suspendu", reason: "Retards", until: "2027-01-05T10:00:00Z", support: "/support" });
  });

  it("identité à vérifier : le périmètre RELAY_OPS est relayé", async () => {
    const { coreFetch, coreErrorResponse } = await import("@/lib/bff/coreBackend");
    answers["GET /api/v1/y"] = { status: 403, body: { code: "IDENTITY_REQUIRED", message: "x", scope: "RELAY_OPS" } };
    const res = (await coreFetch("/api/v1/y").catch(coreErrorResponse)) as Response;
    expect(await res.json()).toMatchObject({ code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" });
  });

  it("message au support : transmis nettoyé et borné, 202 ; vide refusé sans appeler le Core ; 409 relayé", async () => {
    const { POST } = await import("@/app/api/me/support-message/route");
    answers["POST /api/v1/users/me/support-message"] = { status: 202, body: {} };
    expect((await POST(req("/x", { method: "POST", body: { body: "  Je conteste.  " } }))).status).toBe(202);
    expect(JSON.parse(seen[0].body)).toEqual({ body: "Je conteste." });
    seen = [];
    expect((await POST(req("/x", { method: "POST", body: { body: "   " } }))).status).toBe(400);
    expect(seen).toHaveLength(0);
    answers["POST /api/v1/users/me/support-message"] = { status: 409, body: { detail: "Too many" } };
    expect((await POST(req("/x", { method: "POST", body: { body: "encore" } }))).status).toBe(409);
  });

  it("droits sur mes données : le type est borné avant d'appeler le Core, 409 relayé, identifiant d'export vérifié", async () => {
    const { GET, POST } = await import("@/app/api/me/data-requests/route");
    const exported = await import("@/app/api/me/data-requests/[id]/export/route");
    seen = [];
    expect((await POST(req("/x", { method: "POST", body: { kind: "DELETE_ALL" } }))).status).toBe(400);
    expect(seen).toHaveLength(0);
    answers["POST /api/v1/users/me/data-requests"] = { status: 201, body: { id: "r1", kind: "EXPORT", status: "PENDING" } };
    expect((await POST(req("/x", { method: "POST", body: { kind: "EXPORT" } }))).status).toBe(201);
    expect(JSON.parse(seen[0].body)).toEqual({ kind: "EXPORT" });
    answers["POST /api/v1/users/me/data-requests"] = { status: 409, body: { detail: "already" } };
    expect((await POST(req("/x", { method: "POST", body: { kind: "EXPORT" } }))).status).toBe(409);
    answers["GET /api/v1/users/me/data-requests"] = { status: 200, body: [] };
    expect((await GET(req("/x"))).status).toBe(200);
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    expect((await exported.GET(req("/x"), ctx("../etc"))).status).toBe(400);
  });

  it("pièce d'identité : dépôt PRIVÉ puis soumission avec evidence:<fileId>", async () => {
    const { POST } = await import("@/app/api/me/identity/route");
    answers["POST /api/v1/media/evidence"] = { status: 201, body: { fileId: "F1" } };
    answers["POST /api/v1/kyc/submit"] = { status: 202, body: {} };
    const form = new FormData();
    form.append("file", new File(["x"], "cni.png", { type: "image/png" }));
    form.append("documentType", "PASSPORT");
    form.append("actorType", "FREELANCER");
    const res = await POST(req("/x", { method: "POST", form }));
    expect(res.status).toBe(202);
    expect(seen[0].url).toBe("/api/v1/media/evidence?documentType=PASSPORT&public=false");
    expect(seen[0].type).toContain("multipart/form-data");
    expect(seen[1].url).toBe("/api/v1/kyc/submit?actorType=FREELANCER");
    expect(JSON.parse(seen[1].body)).toEqual({ documentUrl: "evidence:F1", documentType: "PASSPORT" });
  });

  it("pièce d'identité : sans type d'acteur, un gestionnaire de relais est soumis comme RELAY_OPERATOR ; un type étranger est refusé", async () => {
    const { POST } = await import("@/app/api/me/identity/route");
    answers["POST /api/v1/media/evidence"] = { status: 201, body: { fileId: "F2" } };
    answers["POST /api/v1/kyc/submit"] = { status: 202, body: {} };
    const form = (actorType?: string) => { const f = new FormData(); f.append("file", new File(["x"], "cni.png", { type: "image/png" })); f.append("documentType", "NATIONAL_ID"); if (actorType) f.append("actorType", actorType); return f; };
    expect((await POST(req("/x", { method: "POST", form: form() }))).status).toBe(202);
    expect(seen.find((s) => s.url.startsWith("/api/v1/kyc/submit"))!.url).toBe("/api/v1/kyc/submit?actorType=RELAY_OPERATOR");
    seen = [];
    expect((await POST(req("/x", { method: "POST", form: form("CLIENT") }))).status).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("pièce d'identité : type inconnu, fichier absent ou trop gros refusés avant tout appel ; dépôt sans identifiant : rien n'est soumis", async () => {
    const { POST } = await import("@/app/api/me/identity/route");
    const f = (type: string, file: File | null) => { const form = new FormData(); if (file) form.append("file", file); form.append("documentType", type); return form; };
    expect((await POST(req("/x", { method: "POST", form: f("PASSPORT", null) }))).status).toBe(400);
    expect((await POST(req("/x", { method: "POST", form: f("SELFIE", new File(["x"], "a.png")) }))).status).toBe(400);
    expect((await POST(req("/x", { method: "POST", form: f("PASSPORT", new File([new Uint8Array(8 * 1024 * 1024 + 1)], "gros.png")) }))).status).toBe(413);
    expect(seen).toHaveLength(0);
    answers["POST /api/v1/media/evidence"] = { status: 201, body: {} };
    expect((await POST(req("/x", { method: "POST", form: f("PASSPORT", new File(["x"], "a.png")) }))).status).toBe(502);
    expect(seen.filter((s) => s.url.includes("kyc"))).toHaveLength(0);
  });
});
