import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";

/** D-402 : la recherche de points proches est ouverte aux visiteurs ; le Core la limite par adresse de client. */
let server: http.Server;
let seen: { url: string; auth?: string; forwarded?: string }[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seen.push({ url: req.url ?? "", auth: req.headers.authorization, forwarded: req.headers["x-forwarded-for"] as string | undefined });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify([{ relayPoint: { id: "r1", name: "Boutique Awa", city: "Yaoundé", latitude: 3.87, longitude: 11.52, freePlaces: 4, parcelCapacity: 10 }, distanceKm: 0.5 }]));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => { seen = []; });

const search = (headers: Record<string, string> = {}) =>
  new NextRequest("http://app.test/api/relay-points?latitude=3.86&longitude=11.51&radiusKm=10", { headers });

describe("recherche publique de points relais (/api/relay-points)", () => {
  it("répond à un visiteur sans jeton et n'envoie aucun Authorization au Core", async () => {
    const { GET } = await import("@/app/api/relay-points/route");
    const res = await GET(search());
    expect(res.status).toBe(200);
    expect((await res.json()).data[0]).toMatchObject({ id: "r1", name: "Boutique Awa", freePlaces: 4, distanceKm: 0.5 });
    expect(seen[0].auth).toBeUndefined();
  });
  it("transmet l'adresse du visiteur (premier élément de X-Forwarded-For) pour que le plafond du Core soit par personne", async () => {
    const { GET } = await import("@/app/api/relay-points/route");
    await GET(search({ "x-forwarded-for": "203.0.113.9, 10.0.0.2" }));
    expect(seen[0].forwarded).toBe("203.0.113.9");
  });
  it("garde le jeton d'une personne connectée", async () => {
    const { GET } = await import("@/app/api/relay-points/route");
    await GET(search({ authorization: "Bearer tok" }));
    expect(seen[0].auth).toBe("Bearer tok");
  });
});
