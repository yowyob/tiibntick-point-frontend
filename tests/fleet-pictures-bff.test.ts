import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const ID = "11111111-1111-1111-1111-111111111111";
const VEH = "22222222-2222-2222-2222-222222222222";
describe("BFF /api/relay-points/[id]/fleet/vehicles/[vehicleId]/photos", () => {
  const route = () => import("@/app/api/relay-points/[id]/fleet/vehicles/[vehicleId]/photos/route");
  const params = (vehicleId = VEH) => ({ params: Promise.resolve({ id: ID, vehicleId }) });
  const post = async (form: FormData, vehicleId = VEH, auth = true) => (await route()).POST(
    new NextRequest("http://localhost/x", { method: "POST", body: form, headers: auth ? { authorization: "Bearer t" } : {} }), params(vehicleId));
  const del = async (qs: string, vehicleId = VEH) => (await route()).DELETE(
    new NextRequest(`http://localhost/x${qs}`, { method: "DELETE", headers: { authorization: "Bearer t" } }), params(vehicleId));

  it("borne l'identifiant, le fichier, le type et la taille avant tout appel au Core", async () => {
    const png = new File(["x"], "a.png", { type: "image/png" });
    const ok = new FormData(); ok.append("file", png);
    expect((await post(ok, "pas-un-uuid")).status).toBe(404);
    expect((await post(new FormData())).status).toBe(400);
    const pdf = new FormData(); pdf.append("file", new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect((await post(pdf)).status).toBe(415);
    const big = new FormData(); big.append("file", new File([new Uint8Array(8 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }));
    expect((await post(big)).status).toBe(413);
  });

  it("le retrait n'accepte qu'un nom d'image, jamais un chemin ni un document", async () => {
    expect((await del("")).status).toBe(400);
    expect((await del("?name=../../etc/passwd")).status).toBe(400);
    expect((await del("?name=cni_recto_1.pdf")).status).toBe(400);
    expect((await del("?name=vehicule_a.jpg", "pas-un-uuid")).status).toBe(404);
  });
});
