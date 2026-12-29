import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/axios", () => ({ default: client }));

import { getHandoverCodes, issueHandoverCodes, revealHandoverCodes } from "@/services/parcelCodeService";
import { getExpected, getMyStorage, getStorage, normalizeExpected } from "@/services/managerService";
import { daysLeft, isReminderLate, normalizeStorage, normalizeStorageEntry, reminderKindKey, storageByPacket, storageStateKey } from "@/lib/storage";

const PACKET = "22222222-2222-4222-8222-222222222222";
const dep = (extra: Record<string, unknown> = {}) => ({ id: "d-1", packetId: PACKET, relayPointId: "rp", status: "DELIVERED", createdAt: "2026-12-20T10:00:00Z", ...extra });

beforeEach(() => { client.get.mockReset(); client.post.mockReset(); });

describe("codes du guichet : émission explicite puis relecture", () => {
  it("getHandoverCodes relit par le BFF sans rien écrire (aucun POST)", async () => {
    client.get.mockResolvedValue({ data: { deliveryId: "d", status: "IN_TRANSIT", depositCode: null, exitCode: null, issuedNow: false } });
    const codes = await getHandoverCodes("p-1", PACKET);
    expect(client.get).toHaveBeenCalledWith("/api/relay-points/p-1/handover-codes", expect.objectContaining({ params: { packetId: PACKET } }));
    expect(client.post).not.toHaveBeenCalled();
    expect(codes).toMatchObject({ depositCode: null, exitCode: null, issuedNow: false });
  });

  it("issueHandoverCodes crée par POST, sans corps, et rend issuedNow", async () => {
    client.post.mockResolvedValue({ data: { deliveryId: "d", status: "IN_TRANSIT", depositCode: "123456", exitCode: null, issuedNow: true } });
    const codes = await issueHandoverCodes("p-1", PACKET);
    expect(client.post).toHaveBeenCalledWith("/api/relay-points/p-1/handover-codes", null, expect.objectContaining({ params: { packetId: PACKET } }));
    expect(codes.issuedNow).toBe(true);
  });

  it("revealHandoverCodes : POST d'abord, puis GET ; le code affiché vient de la relecture, issuedNow du POST", async () => {
    const order: string[] = [];
    client.post.mockImplementation(async () => { order.push("POST"); return { data: { depositCode: "999999", issuedNow: true } }; });
    client.get.mockImplementation(async () => { order.push("GET"); return { data: { deliveryId: "d", status: "IN_TRANSIT", depositCode: "123456", exitCode: null, issuedNow: false } }; });
    const codes = await revealHandoverCodes("p-1", PACKET);
    expect(order).toEqual(["POST", "GET"]);
    expect(codes).toMatchObject({ depositCode: "123456", issuedNow: true });
  });

  it("si l'émission échoue, rien n'est relu et l'erreur remonte telle quelle (réessai possible)", async () => {
    const refusal = { response: { status: 403, data: { code: "IDENTITY_REQUIRED" } } };
    client.post.mockRejectedValue(refusal);
    await expect(revealHandoverCodes("p-1", PACKET)).rejects.toBe(refusal);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("une réponse sans issuedNow vaut faux ; un code illisible vaut null", async () => {
    client.post.mockResolvedValue({ data: { depositCode: "abc" } });
    expect(await issueHandoverCodes("p-1", PACKET)).toMatchObject({ depositCode: null, issuedNow: false });
  });
});

describe("fin de garde et rappels (routes BFF)", () => {
  it("getStorage lit /api/relay-points/{id}/storage et normalise chaque élément", async () => {
    client.get.mockResolvedValue({ data: [{ deposit: dep(), deliveryStatus: "AT_RELAY_HUB", storageEndsAt: "2026-12-27T10:00:00Z", storageDays: 7, storageState: "RUNNING", reminders: [{ kind: "EARLY_1", scheduledAt: "2026-12-21T10:00:00Z", sent: true, sentAt: null }, { kind: "STORAGE_EXPIRING", scheduledAt: "2026-12-26T10:00:00Z", sent: false, sentAt: null }] }] });
    const list = await getStorage("p-1");
    expect(client.get).toHaveBeenCalledWith("/api/relay-points/p-1/storage", expect.anything());
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ packetId: PACKET, storageState: "RUNNING", storageDays: 7, storageEndsAt: "2026-12-27T10:00:00Z", deliveryStatus: "AT_RELAY_HUB" });
    expect(list[0].reminders.map((r) => [r.kind, r.sent])).toEqual([["EARLY_1", true], ["STORAGE_EXPIRING", false]]);
  });

  it("getMyStorage lit /api/relay-points/mine/storage", async () => {
    client.get.mockResolvedValue({ data: [] });
    expect(await getMyStorage()).toEqual([]);
    expect(client.get).toHaveBeenCalledWith("/api/relay-points/mine/storage", expect.anything());
  });

  it("une erreur du BFF remonte (l'écran la montre avec « Réessayer »)", async () => {
    const e = { response: { status: 502 } };
    client.get.mockRejectedValue(e);
    await expect(getStorage("p-1")).rejects.toBe(e);
  });

  it("NONE : ni date ni jours, sans erreur, même si le Core en envoyait ; un colis retiré reste listé", () => {
    const e = normalizeStorageEntry({ deposit: dep({ status: "RETRIEVED" }), deliveryStatus: null, storageEndsAt: "2026-12-27T10:00:00Z", storageDays: 7, storageState: "NONE", reminders: [] })!;
    expect(e).toMatchObject({ storageState: "NONE", storageEndsAt: null, storageDays: null, deliveryStatus: null, reminders: [] });
  });

  it("état inconnu ou absent = NONE ; date illisible = null ; rappel de genre inconnu ignoré ; élément sans colis ignoré", () => {
    expect(normalizeStorageEntry({ deposit: dep(), storageState: "SOMETHING" })!.storageState).toBe("NONE");
    expect(normalizeStorageEntry({ deposit: dep() })!.storageState).toBe("NONE");
    expect(normalizeStorageEntry({ deposit: dep(), storageState: "RUNNING", storageEndsAt: "pas une date", reminders: [{ kind: "WEIRD" }, { kind: "EARLY_2" }] })).toMatchObject({ storageEndsAt: null, reminders: [{ kind: "EARLY_2", sent: false, scheduledAt: null, sentAt: null }] });
    expect(normalizeStorage([{ nothing: true }, null, { deposit: dep() }])).toHaveLength(1);
    expect(normalizeStorage("bad")).toEqual([]);
  });

  it("jamais de contact repris, même si une réponse en portait par erreur", () => {
    const e = normalizeStorageEntry({ deposit: dep({ recipientPhone: "+237600000000" }), storageState: "RUNNING", recipientEmail: "a@b.c", storageEndsAt: "2026-12-27T10:00:00Z" })!;
    expect(JSON.stringify(e)).not.toMatch(/237600|a@b\.c/);
  });

  it("aides : jointure par colis, clés de traduction, rappel en retard, jours restants", () => {
    const e = normalizeStorageEntry({ deposit: dep(), storageState: "RUNNING", storageEndsAt: "2026-12-27T10:00:00Z", reminders: [] })!;
    expect(storageByPacket([e]).get(PACKET)).toBe(e);
    expect(storageStateKey("EXPIRED")).toBe("manager.storage.state_expired");
    expect(reminderKindKey("STORAGE_EXPIRING")).toBe("manager.storage.reminder_storage_expiring");
    const now = Date.parse("2026-12-25T10:00:00Z");
    expect(isReminderLate({ kind: "EARLY_1", scheduledAt: "2026-12-24T10:00:00Z", sent: false, sentAt: null }, now)).toBe(true);
    expect(isReminderLate({ kind: "EARLY_1", scheduledAt: "2026-12-24T10:00:00Z", sent: true, sentAt: null }, now)).toBe(false);
    expect(daysLeft("2026-12-27T10:00:00Z", now)).toBe(2);
    expect(daysLeft("2026-12-25T12:00:00Z", now)).toBe(0);
    expect(daysLeft("2026-12-24T09:00:00Z", now)).toBeLessThan(0);
    expect(daysLeft(null, now)).toBeNull();
  });
});

describe("colis attendus : mode et état du contact du destinataire", () => {
  it("normalise recipientMode et recipientContact ; un état inconnu n'est pas deviné", () => {
    expect(normalizeExpected({ deliveryNeedId: "n", recipientMode: "NO_CONTACT", recipientContact: "NONE" })).toMatchObject({ recipientMode: "NO_CONTACT", recipientContact: "NONE" });
    expect(normalizeExpected({ deliveryNeedId: "n", recipientContact: "WHATEVER" }).recipientContact).toBeNull();
    expect(normalizeExpected({ deliveryNeedId: "n" })).toMatchObject({ recipientMode: null, recipientContact: null });
  });

  it("getExpected passe par le BFF et normalise chaque colis", async () => {
    client.get.mockResolvedValue({ data: { data: [{ deliveryNeedId: "n1", title: "Colis", recipientMode: "ACCOUNT", recipientContact: "ACCOUNT" }] } });
    const list = await getExpected("p-1");
    expect(client.get).toHaveBeenCalledWith("/api/relay-points/p-1/expected-parcels");
    expect(list[0]).toMatchObject({ deliveryNeedId: "n1", recipientContact: "ACCOUNT" });
  });
});
