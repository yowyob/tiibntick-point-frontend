import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { createSeenTracker, nextPollDelay } from "@/lib/inboxEvents";
import { toInboxItem } from "@/services/inboxService";

/** Faux Core : enregistre ce qu'il reçoit, répond selon la route. */
let server: http.Server;
let seen: { method: string; url: string; auth?: string }[] = [];
let answers: Record<string, { status: number; body?: unknown; type?: string }> = {};

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
    seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization });
    const a = answers[key] ?? { status: 404, body: { message: "inconnu" } };
    res.writeHead(a.status, { "content-type": a.type ?? "application/json" });
    res.end(a.body === undefined ? "" : typeof a.body === "string" ? a.body : JSON.stringify(a.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => { seen = []; answers = {}; });

const req = (url: string, method = "GET", auth: string | null = "Bearer tok") =>
  new NextRequest(`http://app.test${url}`, { method, headers: auth ? { authorization: auth } : {} });
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });

describe("relais de la boîte de notifications (/api/me/inbox)", () => {
  it("relaie la liste avec la requête et le jeton de la personne", async () => {
    answers["GET /api/v1/gofp/notifications/mine"] = { status: 200, body: { items: [{ id: "n1", title: "Colis déposé", message: "m", readAt: null }], unread: 1 } };
    const { GET } = await import("@/app/api/me/inbox/[...path]/route");
    const res = await GET(req("/api/me/inbox/mine?page=0&size=30"), ctx(["mine"]));
    expect(res.status).toBe(200);
    expect((await res.json()).unread).toBe(1);
    expect(seen[0]).toMatchObject({ method: "GET", url: "/api/v1/gofp/notifications/mine?page=0&size=30", auth: "Bearer tok" });
  });
  it("relaie « lu » et « tout lu » en POST", async () => {
    answers["POST /api/v1/gofp/notifications/read-all"] = { status: 200, body: { updated: 2 } };
    answers["POST /api/v1/gofp/notifications/0b8b7a4e-1111-4222-8333-444455556666/read"] = { status: 200, body: {} };
    const { POST } = await import("@/app/api/me/inbox/[...path]/route");
    expect((await POST(req("/api/me/inbox/read-all", "POST"), ctx(["read-all"]))).status).toBe(200);
    expect((await POST(req("/x", "POST"), ctx(["0b8b7a4e-1111-4222-8333-444455556666", "read"]))).status).toBe(200);
    expect(seen.map((s) => s.method)).toEqual(["POST", "POST"]);
  });
  it("ne relaie rien d'autre que la boîte de la personne", async () => {
    const { GET } = await import("@/app/api/me/inbox/[...path]/route");
    for (const path of [["admin"], ["..", "x"], ["mine", "extra"], ["abc", "delete"]]) {
      expect((await GET(req("/x"), ctx(path))).status).toBe(404);
    }
    expect(seen).toHaveLength(0);
  });
  it("refuse sans jeton, sans appeler le Core", async () => {
    const { GET } = await import("@/app/api/me/inbox/[...path]/route");
    expect((await GET(req("/x", "GET", null), ctx(["mine"]))).status).toBe(401);
    expect(seen).toHaveLength(0);
  });
  it("répète le statut d'erreur du Core (503 : boîte indisponible)", async () => {
    answers["GET /api/v1/gofp/notifications/mine"] = { status: 503, body: { message: "Kernel indisponible" } };
    const { GET } = await import("@/app/api/me/inbox/[...path]/route");
    expect((await GET(req("/x"), ctx(["mine"]))).status).toBe(503);
  });
});

describe("photo de profil (/api/me/photo)", () => {
  it("renvoie l'image du Core avec son type", async () => {
    answers["GET /api/v1/actors/me/photo/content"] = { status: 200, body: "PNGDATA", type: "image/png" };
    const { GET } = await import("@/app/api/me/photo/route");
    const res = await GET(req("/api/me/photo"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.text()).toBe("PNGDATA");
    expect(seen[0].auth).toBe("Bearer tok");
  });
  it("404 sans photo, 502 quand le Core est en panne, 401 sans jeton", async () => {
    const { GET } = await import("@/app/api/me/photo/route");
    answers["GET /api/v1/actors/me/photo/content"] = { status: 404, body: { message: "none" } };
    expect((await GET(req("/api/me/photo"))).status).toBe(404);
    answers["GET /api/v1/actors/me/photo/content"] = { status: 500, body: {} };
    expect((await GET(req("/api/me/photo"))).status).toBe(502);
    expect((await GET(req("/api/me/photo", "GET", null))).status).toBe(401);
  });
});

describe("boîte : lecture des données et relève", () => {
  it("lit une notification du Core (lue quand readAt est posé)", () => {
    expect(toInboxItem({ id: 7, title: "T", message: "M", readAt: "2026-12-24T08:00:00Z", linkId: 3 })).toMatchObject({ id: "7", read: true, linkId: "3" });
    expect(toInboxItem({ id: "a" })).toMatchObject({ id: "a", title: "", message: "", read: false });
  });
  it("délai de relève : 1 min, doublé à chaque échec, plafonné à 10 min", () => {
    expect([0, 1, 2, 3, 4, 9].map(nextPollDelay)).toEqual([60_000, 120_000, 240_000, 480_000, 600_000, 600_000]);
  });
  it("la première lecture n'annonce rien, les suivantes annoncent seulement le non lu et nouveau", () => {
    const seen = createSeenTracker();
    expect(seen.fresh([{ id: "1" }, { id: "2" }])).toEqual([]);
    expect(seen.fresh([{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4", read: true }]).map((i) => i.id)).toEqual(["3"]);
    expect(seen.fresh([{ id: "3" }])).toEqual([]);
  });
});
