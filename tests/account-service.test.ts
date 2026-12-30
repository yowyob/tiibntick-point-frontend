import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/axios", () => ({ default: client }));

import { acceptTerms, askDataRequest, downloadMyExport, getMyAccount, listMyDataRequests, sendSupportMessage, submitIdentityDocument } from "@/services/accountService";

describe("accountService (via le BFF de ce front)", () => {
  beforeEach(() => { client.get.mockReset(); client.post.mockReset(); });

  it("lit mon statut", async () => {
    client.get.mockResolvedValue({ data: { userId: "u1", status: "RESTRICTED", identityStatus: "VERIFIED", identityVerified: true } });
    expect(await getMyAccount()).toMatchObject({ status: "RESTRICTED", identityVerified: true });
    expect(client.get).toHaveBeenCalledWith("/api/me/account");
  });

  it("accepte la version des conditions exigée, et refuse une version vide, trop longue ou avec espace", async () => {
    client.post.mockResolvedValue({});
    await acceptTerms(" 2027-01 ");
    expect(client.post).toHaveBeenCalledWith("/api/me/terms", { version: "2027-01" });
    client.post.mockClear();
    for (const bad of ["", "v 2", "x".repeat(17)]) await expect(acceptTerms(bad)).rejects.toThrow();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("envoie un message au support, espaces retirés", async () => {
    client.post.mockResolvedValue({});
    await sendSupportMessage("  Je conteste.  ");
    expect(client.post).toHaveBeenCalledWith("/api/me/support-message", { body: "Je conteste." });
  });

  it("envoie la pièce en un seul appel multipart (le BFF dépose en privé puis soumet)", async () => {
    client.post.mockResolvedValue({});
    await submitIdentityDocument(new File(["x"], "cni.png", { type: "image/png" }), "NATIONAL_ID");
    const [url, form] = client.post.mock.calls[0];
    expect(url).toBe("/api/me/identity");
    expect(form).toBeInstanceOf(FormData);
    expect((form as FormData).get("documentType")).toBe("NATIONAL_ID");
    expect((form as FormData).get("actorType")).toBe("RELAY_OPERATOR");
    expect((form as FormData).get("file")).toBeInstanceOf(File);
  });

  it("demande l'export ou l'effacement, liste mes demandes et télécharge l'export accepté", async () => {
    client.post.mockResolvedValue({ data: { id: "r1", kind: "ERASURE", status: "PENDING", overdue: false } });
    expect(await askDataRequest("ERASURE")).toMatchObject({ id: "r1", status: "PENDING" });
    expect(client.post).toHaveBeenCalledWith("/api/me/data-requests", { kind: "ERASURE" });
    client.get.mockResolvedValueOnce({ data: [{ id: "r1", kind: "EXPORT", status: "COMPLETED" }] });
    expect(await listMyDataRequests()).toHaveLength(1);
    client.get.mockResolvedValueOnce({ data: { userId: "u1" } });
    expect(JSON.parse(await downloadMyExport("r1"))).toEqual({ userId: "u1" });
    expect(client.get).toHaveBeenLastCalledWith("/api/me/data-requests/r1/export");
  });
});
