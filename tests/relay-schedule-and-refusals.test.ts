import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

import { toCoreSchedule, toSchedule } from "@/lib/bff/schedule";
import { handoverProblemKey, handoverProblemParams, readHandoverProblem } from "@/lib/parcelCodes";
import { readRefusal } from "@/lib/account";

/** Faux Core : réponses choisies route par route, avec leurs en-têtes (pagination, Retry-After). */
let server: http.Server;
let seen: { method: string; url: string; body: string }[] = [];
let answers: Record<string, { status: number; body?: unknown; headers?: Record<string, string> } | ((url: string) => { status: number; body?: unknown; headers?: Record<string, string> })> = {};

const BASE = "/api/v1/gofp/relay-point-profiles";
const MINE = { id: "p-1", coreRelayPointId: "r-1", name: "Pharmacie du Carrefour", status: "APPROVED", isActive: true };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const key = `${req.method} ${(req.url ?? "").split("?")[0]}`;
      seen.push({ method: req.method ?? "", url: req.url ?? "", body: Buffer.concat(chunks).toString() });
      const a = answers[key];
      const answer = typeof a === "function" ? a(req.url ?? "") : a ?? { status: 404, body: { message: `inconnu ${key}` } };
      res.writeHead(answer.status, { "content-type": "application/json", ...(answer.headers ?? {}) });
      res.end(answer.body === undefined ? "" : JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => { seen = []; answers = {}; });

const req = (url: string, init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(`http://app.test${url}`, {
    method: init.method ?? "GET",
    headers: { authorization: "Bearer tok", "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

const asCurrentPoint = () => {
  answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE] };
  answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
};
const ctx = (id = "p-1", closureId?: string) => ({ params: Promise.resolve({ id, closureId: closureId ?? "" }) });

describe("calendrier du point : forme du Core ↔ forme de l'écran", () => {
  it("sans horaire déclaré, le relais est toujours ouvert et la semaine garde un gabarit", () => {
    const s = toSchedule({ relayId: "r", timezone: "", hours: [], closures: [], openNow: true });
    expect(s.declared).toBe(false);
    expect(s.hours).toHaveLength(7);
    expect(s.hours.find((h) => h.dayOfWeek === "SUNDAY")?.isClosed).toBe(true);
    expect(s.hours.find((h) => h.dayOfWeek === "MONDAY")).toMatchObject({ openTime: "08:00", closeTime: "18:00", isClosed: false });
  });

  it("avec des horaires, un jour absent est fermé et les heures sont rognées à HH:mm", () => {
    const s = toSchedule({ timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00:00", closesAt: "17:30" }], openNow: false, nextOpening: "2027-01-04T07:00:00Z", closedBecause: "OUTSIDE_HOURS" });
    expect(s.declared).toBe(true);
    expect(s.hours[0]).toEqual({ dayOfWeek: "MONDAY", openTime: "08:00", closeTime: "17:30", isClosed: false });
    expect(s.hours[1]).toMatchObject({ dayOfWeek: "TUESDAY", isClosed: true, openTime: null });
    expect(s).toMatchObject({ openNow: false, nextOpening: "2027-01-04T07:00:00Z", closedBecause: "OUTSIDE_HOURS", timezone: "Africa/Douala" });
  });

  it("n'envoie au Core que les jours ouverts, lundi = 1 ; refuse fuseau absent, heure absente ou fermeture avant l'ouverture", () => {
    const week = toSchedule({ timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }, { dayOfWeek: 7, opensAt: "09:00", closesAt: "12:00" }] }).hours;
    expect(toCoreSchedule("Africa/Douala", week)).toEqual({ timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }, { dayOfWeek: 7, opensAt: "09:00", closesAt: "12:00" }] });
    expect(toCoreSchedule("  ", week)).toBeNull();
    expect(toCoreSchedule("Africa/Douala", week.map((h) => (h.dayOfWeek === "MONDAY" ? { ...h, openTime: "18:00", closeTime: "08:00" } : h)))).toBeNull();
    expect(toCoreSchedule("Africa/Douala", week.map((h) => (h.dayOfWeek === "MONDAY" ? { ...h, openTime: null } : h)))).toBeNull();
    // Tout fermé = plus d'horaire, donc toujours ouvert : le fuseau n'est alors plus exigé.
    expect(toCoreSchedule("", week.map((h) => ({ ...h, isClosed: true })))).toEqual({ timezone: "", hours: [] });
  });
});

describe("routes du calendrier (faux Core)", () => {
  it("GET lit le calendrier du point courant", async () => {
    asCurrentPoint();
    answers[`GET ${BASE}/mine/schedule`] = { status: 200, body: { timezone: "Africa/Douala", hours: [{ dayOfWeek: 2, opensAt: "08:00", closesAt: "12:00" }], closures: [{ id: "c1", startsOn: "2027-01-01", endsOn: "2027-01-01", label: "Jour de l'an" }], openNow: true } };
    const { GET } = await import("@/app/api/relay-points/[id]/schedule/route");
    const res = await GET(req("/api/relay-points/p-1/schedule"), ctx());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.hours[1]).toMatchObject({ dayOfWeek: "TUESDAY", openTime: "08:00", isClosed: false });
    expect(json.data.closures).toEqual([{ id: "c1", startsOn: "2027-01-01", endsOn: "2027-01-01", label: "Jour de l'an", reason: null }]);
  });

  it("PUT envoie le fuseau et les heures au format du Core, et refuse sans appeler le Core une semaine invalide", async () => {
    asCurrentPoint();
    answers[`PUT ${BASE}/mine/schedule`] = { status: 200, body: { timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }], closures: [], openNow: true } };
    const { PUT } = await import("@/app/api/relay-points/[id]/schedule/route");
    const week = toSchedule({ timezone: "x", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }] }).hours;
    const ok = await PUT(req("/api/relay-points/p-1/schedule", { method: "PUT", body: { timezone: "Africa/Douala", hours: week } }), ctx());
    expect(ok.status).toBe(200);
    expect(JSON.parse(seen.find((s) => s.method === "PUT")!.body)).toEqual({ timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }] });

    seen = [];
    const bad = await PUT(req("/api/relay-points/p-1/schedule", { method: "PUT", body: { timezone: "", hours: week } }), ctx());
    expect(bad.status).toBe(400);
    expect(seen.some((s) => s.method === "PUT")).toBe(false);
  });

  it("un autre point que le point courant demande d'abord un changement de contexte (409), sans écrire", async () => {
    answers[`GET ${BASE}/mine/all`] = { status: 200, body: [MINE, { ...MINE, id: "p-2", coreRelayPointId: "r-2" }] };
    answers[`GET ${BASE}/mine`] = { status: 200, body: MINE };
    const { PUT } = await import("@/app/api/relay-points/[id]/schedule/route");
    const res = await PUT(req("/api/relay-points/p-2/schedule", { method: "PUT", body: { timezone: "Africa/Douala", hours: [] } }), ctx("p-2"));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("NOT_CURRENT_POINT");
    expect(seen.some((s) => s.method === "PUT")).toBe(false);
  });

  it("fermeture : dates contrôlées avant l'appel, création en 201, retrait par identifiant valide", async () => {
    asCurrentPoint();
    answers[`POST ${BASE}/mine/closures`] = { status: 201, body: { id: "c9", startsOn: "2027-05-01", endsOn: "2027-05-02" } };
    const { POST } = await import("@/app/api/relay-points/[id]/closures/route");
    const bad = await POST(req("/api/relay-points/p-1/closures", { method: "POST", body: { startsOn: "2027-05-03", endsOn: "2027-05-02" } }), ctx());
    expect(bad.status).toBe(400);
    expect(seen.some((s) => s.method === "POST")).toBe(false);
    const ok = await POST(req("/api/relay-points/p-1/closures", { method: "POST", body: { startsOn: "2027-05-01", endsOn: "2027-05-02", label: " Travaux " } }), ctx());
    expect(ok.status).toBe(201);
    expect(JSON.parse(seen.find((s) => s.method === "POST")!.body)).toMatchObject({ startsOn: "2027-05-01", endsOn: "2027-05-02", label: "Travaux" });

    const id = "123e4567-e89b-12d3-a456-426614174000";
    answers[`DELETE ${BASE}/mine/closures/${id}`] = { status: 204 };
    const { DELETE } = await import("@/app/api/relay-points/[id]/closures/[closureId]/route");
    expect((await DELETE(req(`/x`, { method: "DELETE" }), ctx("p-1", "pas-un-uuid"))).status).toBe(400);
    expect((await DELETE(req(`/x`, { method: "DELETE" }), ctx("p-1", id))).status).toBe(200);
  });
});

describe("listes fenêtrées et refus typés du Core", () => {
  it("coreFetch enchaîne les fenêtres tant que le Core dit X-Has-More", async () => {
    const { coreFetch } = await import("@/lib/bff/coreBackend");
    answers["GET /list"] = (url) =>
      url.includes("offset=2")
        ? { status: 200, body: [{ n: 3 }], headers: { "x-has-more": "false", "x-page-offset": "2" } }
        : { status: 200, body: [{ n: 1 }, { n: 2 }], headers: { "x-has-more": "true", "x-page-offset": "0" } };
    expect(await coreFetch("/list", { authorization: "Bearer tok" })).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(seen.map((s) => s.url)).toEqual(["/list", "/list?offset=2"]);
  });

  it("une écriture ou une liste déjà décalée ne suit pas les fenêtres", async () => {
    const { coreFetch } = await import("@/lib/bff/coreBackend");
    answers["GET /list"] = { status: 200, body: [{ n: 1 }], headers: { "x-has-more": "true" } };
    await coreFetch("/list?offset=5");
    expect(seen).toHaveLength(1);
  });

  it("garde les propriétés d'un relais plein et d'un relais fermé jusqu'à l'écran, qui en tire un message", async () => {
    const { coreFetch, coreErrorResponse } = await import("@/lib/bff/coreBackend");
    answers["POST /full"] = { status: 409, body: { code: "RELAY_FULL", message: "plein", capacity: 20, relayId: "r1", secret: "x", nearby: [{ relayId: "r2", name: "Kiosque", distanceKm: 1.2, availableSlots: 4, latitude: 4, longitude: 9, internal: "no" }] } };
    const full = await coreFetch("/full", { method: "POST" }).catch((e) => coreErrorResponse(e));
    const fullBody = await (full as Response).json();
    expect(fullBody).toMatchObject({ code: "RELAY_FULL", capacity: 20, nearby: [{ relayId: "r2", name: "Kiosque", distanceKm: 1.2, availableSlots: 4 }] });
    expect(fullBody.secret).toBeUndefined();
    expect(fullBody.nearby[0].internal).toBeUndefined();
    const problem = readHandoverProblem({ response: { status: 409, data: fullBody } });
    expect(problem).toMatchObject({ kind: "RELAY_FULL", capacity: 20, nearby: [{ relayId: "r2", name: "Kiosque" }] });
    expect(handoverProblemKey(problem!)).toBe("parcel.handover.err_relay_full");

    answers["POST /closed"] = { status: 409, body: { properties: { code: "RELAY_CLOSED", nextOpening: "2027-01-04T07:00:00Z", closedBecause: "HOLIDAY", relayId: "r1" } } };
    const closed = await coreFetch("/closed", { method: "POST" }).catch((e) => coreErrorResponse(e));
    const closedProblem = readHandoverProblem({ response: { status: 409, data: await (closed as Response).json() } });
    expect(closedProblem).toEqual({ kind: "RELAY_CLOSED", nextOpening: "2027-01-04T07:00:00Z", because: "HOLIDAY" });
    const t = (k: string, p?: Record<string, unknown>) => `${k}|${JSON.stringify(p ?? {})}`;
    expect(handoverProblemParams(closedProblem!, t)).toMatchObject({ because: expect.stringContaining("closed_because_HOLIDAY") });
  });

  it("un 429 de limitation est reconnu avec son attente, sans le confondre avec le blocage des codes faux", () => {
    expect(readHandoverProblem({ response: { status: 429, data: { code: "RATE_LIMITED", retryAfterSeconds: 30 } } })).toEqual({ kind: "RATE_LIMITED", retryAfterSeconds: 30 });
    expect(readHandoverProblem({ response: { status: 429, data: { code: "RATE_LIMITED" } } })).toEqual({ kind: "RATE_LIMITED", retryAfterSeconds: 60 });
    expect(readHandoverProblem({ response: { status: 429, data: { code: "HANDOVER_CODE_BLOCKED", retryAfterSeconds: 600 } } })).toEqual({ kind: "BLOCKED", retryAfterSeconds: 600 });
  });

  it("les conditions d'utilisation à accepter sont reconnues, avec leur version", () => {
    expect(readRefusal({ response: { status: 403, data: { code: "TERMS_REQUIRED", termsVersion: "2027-01" } } })).toEqual({ kind: "TERMS", code: "TERMS_REQUIRED", termsVersion: "2027-01" });
    expect(readRefusal({ response: { status: 403, data: { properties: { code: "TERMS_REQUIRED", termsVersion: "v2" } } } })).toMatchObject({ kind: "TERMS", termsVersion: "v2" });
  });
});
