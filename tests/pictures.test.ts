import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { MAX_PICTURES, pictureName, pictureSrc } from "@/lib/pictures";
import { allPictures } from "@/components/console/VisualsPanel";

/** D-403 : les images du Core sont des chemins ; elles passent par le relais de cette application pour s'afficher. */
describe("images du point relais", () => {
  it("six images au plus, un chemin du Core devient l'adresse du relais, le reste est refusé", () => {
    expect(MAX_PICTURES).toBe(6);
    expect(pictureSrc("uploads/images/point_ab-12.jpg")).toBe("/api/files/images/point_ab-12.jpg");
    expect(pictureSrc("/uploads/images/devanture_1.png?x=1")).toBe("/api/files/images/devanture_1.png");
    expect(pictureSrc("https://media.example/a.jpg")).toBe("https://media.example/a.jpg");
    expect(pictureSrc("api/v1/gofp/files/private/cni_recto_1.pdf")).toBeUndefined();
    // seul le dernier segment compte : un chemin piégé ne sort jamais du dossier des images
    expect(pictureSrc("uploads/images/../../x.jpg")).toBe("/api/files/images/x.jpg");
    expect(pictureSrc("uploads/images/a b.jpg")).toBeUndefined();
    expect(pictureSrc(null)).toBeUndefined();
    expect(pictureName("uploads/images/point_a.jpg")).toBe("point_a.jpg");
  });
  it("toutes les images : la liste du Core, ou la devanture et l'intérieur d'une ancienne réponse", () => {
    expect(allPictures({ photoUrls: ["a.jpg", "b.jpg"], storefrontPhotoUrl: "a.jpg" })).toEqual(["a.jpg", "b.jpg"]);
    expect(allPictures({ storefrontPhotoUrl: "a.jpg", shopPhotoUrl: null })).toEqual(["a.jpg"]);
    expect(allPictures({})).toEqual([]);
  });
});

describe("relais d'images et recherche (/api/files/images, /api/relay-points)", () => {
  let server: http.Server;
  const seen: string[] = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      seen.push(req.url ?? "");
      if (req.url?.startsWith("/uploads/images/point_ok.jpg")) { res.writeHead(200, { "content-type": "image/jpeg" }); return void res.end(Buffer.from([0xff, 0xd8, 0xff])); }
      if (req.url?.startsWith("/uploads/images/point_html.jpg")) { res.writeHead(200, { "content-type": "text/html" }); return void res.end("<script>"); }
      if (req.url?.startsWith("/api/v1/gofp/relay-point-profiles/nearby")) {
        res.writeHead(200, { "content-type": "application/json" });
        return void res.end(JSON.stringify([{ relayPoint: { id: "r1", name: "Awa", photoUrls: ["uploads/images/devanture_1.jpg", "uploads/images/point_ok.jpg", "api/v1/gofp/files/private/cni_1.pdf"] }, distanceKm: 1 }]));
      }
      res.writeHead(404, { "content-type": "application/json" }); res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env.CORE_BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const get = async (name: string) => {
    const { GET } = await import("@/app/api/files/images/[name]/route");
    return GET(new NextRequest(`http://app.test/api/files/images/${name}`), { params: Promise.resolve({ name }) });
  };

  it("relaie l'image publique du Core, sans jeton, avec son type", async () => {
    const res = await get("point_ok.jpg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await res.arrayBuffer()).byteLength).toBe(3);
  });
  it("ne relaie jamais autre chose qu'une image : nom hors modèle (404 sans appel au Core), type inattendu (502), image inconnue (404)", async () => {
    seen.length = 0;
    expect((await get("..%2Fsecret.jpg")).status).toBe(404);
    expect((await get("cni_recto_1.pdf")).status).toBe(404);
    expect(seen).toEqual([]);
    expect((await get("point_html.jpg")).status).toBe(502);
    expect((await get("point_absent.jpg")).status).toBe(404);
  });
  it("la recherche donne à chaque point ses images, par le relais, sans les chemins qui n'en sont pas", async () => {
    const { GET } = await import("@/app/api/relay-points/route");
    const res = await GET(new NextRequest("http://app.test/api/relay-points?latitude=3.86&longitude=11.51"));
    expect((await res.json()).data[0].photos).toEqual(["/api/files/images/devanture_1.jpg", "/api/files/images/point_ok.jpg"]);
  });
});
