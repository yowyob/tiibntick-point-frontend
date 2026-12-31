import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/axios", () => ({ default: client }));

import { getVisuals, removeVisual, uploadVisual } from "@/services/managerService";

const ID = "11111111-1111-1111-1111-111111111111";
const post = async (form: FormData, auth = true) => {
  const { POST } = await import("@/app/api/relay-points/[id]/visuals/route");
  const req = new NextRequest("http://localhost/api/relay-points/x/visuals", { method: "POST", body: form, headers: auth ? { authorization: "Bearer t" } : {} });
  return POST(req, { params: Promise.resolve({ id: ID }) });
};

describe("photos du point relais", () => {
  beforeEach(() => { client.get.mockReset(); client.post.mockReset(); client.delete.mockReset(); });

  it("le BFF borne le type, le fichier et la taille avant d'appeler le Core", async () => {
    const png = new File(["x"], "a.png", { type: "image/png" });
    expect((await post(new FormData(), false)).status).toBe(401);
    const f1 = new FormData(); f1.append("file", png); f1.append("kind", "logo");
    expect((await post(f1)).status).toBe(400);
    const f2 = new FormData(); f2.append("kind", "shop");
    expect((await post(f2)).status).toBe(400);
    const f3 = new FormData(); f3.append("file", new File(["x"], "a.pdf", { type: "application/pdf" })); f3.append("kind", "shop");
    expect((await post(f3)).status).toBe(415);
    const f4 = new FormData(); f4.append("file", new File([new Uint8Array(8 * 1024 * 1024 + 1)], "big.png", { type: "image/png" })); f4.append("kind", "storefront");
    expect((await post(f4)).status).toBe(413);
  });

  it("le service lit les photos et dépose une image avec son type", async () => {
    client.get.mockResolvedValue({ data: { data: { storefrontPhotoUrl: "u1" } } });
    expect(await getVisuals(ID)).toEqual({ storefrontPhotoUrl: "u1" });
    expect(client.get.mock.calls[0][0]).toBe(`/api/relay-points/${ID}/visuals`);
    client.post.mockResolvedValue({ data: { data: { shopPhotoUrl: "u2" } } });
    const out = await uploadVisual(ID, "shop", new File(["x"], "a.png", { type: "image/png" }));
    expect(out).toEqual({ shopPhotoUrl: "u2" });
    const [url, form] = client.post.mock.calls[0];
    expect(url).toBe(`/api/relay-points/${ID}/visuals`);
    expect((form as FormData).get("kind")).toBe("shop");
  });

  it("D-403 : le service dépose une image de galerie et retire une image par son nom", async () => {
    client.post.mockResolvedValue({ data: { data: { photoUrls: ["uploads/images/point_a.jpg"] } } });
    const out = await uploadVisual(ID, "gallery", new File(["x"], "a.png", { type: "image/png" }));
    expect(out.photoUrls).toHaveLength(1);
    expect((client.post.mock.calls[0][1] as FormData).get("kind")).toBe("gallery");
    client.delete.mockResolvedValue({ data: { data: { photoUrls: [] } } });
    expect(await removeVisual(ID, "point_a.jpg")).toEqual({ photoUrls: [] });
    expect(client.delete.mock.calls[0]).toEqual([`/api/relay-points/${ID}/visuals`, { params: { name: "point_a.jpg" } }]);
  });

  it("D-403 : le BFF accepte le type « gallery » et refuse un nom d'image qui n'en est pas un au retrait", async () => {
    const f = new FormData(); f.append("file", new File(["x"], "a.pdf", { type: "application/pdf" })); f.append("kind", "gallery");
    expect((await post(f)).status).toBe(415); // le type est connu : c'est le fichier qui est refusé
    const { DELETE } = await import("@/app/api/relay-points/[id]/visuals/route");
    const del = (qs: string, auth = true) => DELETE(
      new NextRequest(`http://localhost/api/relay-points/x/visuals${qs}`, { method: "DELETE", headers: auth ? { authorization: "Bearer t" } : {} }),
      { params: Promise.resolve({ id: ID }) });
    expect((await del("?name=point_a.jpg", false)).status).toBe(401);
    expect((await del("")).status).toBe(400);
    expect((await del("?name=../../etc/passwd")).status).toBe(400);
    expect((await del("?name=cni_recto_x.pdf")).status).toBe(400);
  });
});
