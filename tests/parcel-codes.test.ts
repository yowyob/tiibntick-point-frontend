import { describe, expect, it } from "vitest";
import {
  applicableCode, blockSecondsFrom, isMine, couriersOf, errorCodeOf, formatCountdown, forgetBlock, groupCode, handoverErrorKey, isSixDigits, mergeParcelMessages,
  normalizeParcelMessage, normalizeParties, normalizeRevealed, normalizeStepCodes, parcelCodeErrorKey, parseMessageEvent, readHandoverProblem, rememberBlock, remainingBlockSeconds,
} from "@/lib/parcelCodes";

const err = (status: number | undefined, data?: unknown) => ({ response: status === undefined ? undefined : { status, data } });

describe("refus de remise : ce que le Core a dit", () => {
  it("400 INVALID_HANDOVER_CODE et 422 PICKUP_CODE_INVALID = code incorrect", () => {
    expect(readHandoverProblem(err(400, { code: "INVALID_HANDOVER_CODE" }))).toEqual({ kind: "INVALID" });
    expect(readHandoverProblem(err(422, { code: "PICKUP_CODE_INVALID" }))).toEqual({ kind: "INVALID" });
  });
  it("429 HANDOVER_CODE_BLOCKED : durée donnée, sinon lue dans le message, sinon 15 minutes", () => {
    expect(readHandoverProblem(err(429, { code: "HANDOVER_CODE_BLOCKED", retryAfterSeconds: 420 }))).toEqual({ kind: "BLOCKED", retryAfterSeconds: 420 });
    expect(blockSecondsFrom(err(429, { message: "Trop de codes incorrects : réessayez dans 12 minute(s)." }))).toBe(720);
    expect(blockSecondsFrom(err(429, { code: "HANDOVER_CODE_BLOCKED" }))).toBe(900);
  });
  it("409 NOT_DESTINATION_RELAY et 403 IDENTITY_REQUIRED", () => {
    expect(readHandoverProblem(err(409, { code: "NOT_DESTINATION_RELAY" }))).toEqual({ kind: "NOT_DESTINATION_RELAY" });
    expect(readHandoverProblem(err(403, { code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" }))).toEqual({ kind: "IDENTITY_REQUIRED" });
  });
  it("autres refus : phrase propre au cas, sinon la phrase générique ; jamais de texte brut du serveur", () => {
    expect(readHandoverProblem(err(500))).toBeNull();
    expect(handoverErrorKey(err(400, { code: "INVALID_HANDOVER_CODE" }))).toBe("parcel.handover.err_invalid");
    expect(handoverErrorKey(err(429, { code: "HANDOVER_CODE_BLOCKED" }))).toBe("parcel.handover.err_blocked");
    expect(handoverErrorKey(err(409, { code: "ALREADY_RETRIEVED" }))).toBe("parcel.handover.err_state");
    expect(handoverErrorKey(err(404))).toBe("parcel.handover.err_not_found");
    expect(handoverErrorKey(err(403, { code: "ACCOUNT_BANNED" }))).toBe("parcel.handover.err_forbidden");
    expect(handoverErrorKey(err(undefined))).toBe("parcel.handover.err_offline");
    expect(handoverErrorKey(err(500))).toBe("manager.handover.failed");
    expect(errorCodeOf({ response: { data: { properties: { code: "X" } } } })).toBe("X");
  });
  it("le code de livraison fait exactement 6 chiffres (un autre compterait un essai faux pour rien)", () => {
    expect(isSixDigits("123456")).toBe(true);
    for (const bad of ["12345", "1234567", "12 456", "abcdef", ""]) expect(isSixDigits(bad)).toBe(false);
  });
});

describe("blocage : échéance gardée pendant la session", () => {
  it("décompte puis levée ; oublier le blocage le lève", () => {
    const now = 1_000_000;
    rememberBlock("p:c", 90, now);
    expect(remainingBlockSeconds("p:c", now + 30_000)).toBe(60);
    expect(remainingBlockSeconds("p:c", now + 91_000)).toBe(0);
    rememberBlock("p:d", 90, now);
    forgetBlock("p:d");
    expect(remainingBlockSeconds("p:d", now)).toBe(0);
    expect(formatCountdown(872)).toBe("14:32");
    expect(formatCountdown(5)).toBe("0:05");
  });
});

describe("codes du guichet", () => {
  it("dépôt quand le colis arrive, sortie quand il est stocké, rien sinon ; un texte qui n'est pas un code est ignoré", () => {
    expect(applicableCode(normalizeStepCodes({ deliveryId: "d", status: "IN_TRANSIT", depositCode: "123456", exitCode: null }))).toEqual({ kind: "DEPOSIT", code: "123456" });
    expect(applicableCode(normalizeStepCodes({ exitCode: "654321" }))).toEqual({ kind: "EXIT", code: "654321" });
    expect(applicableCode(normalizeStepCodes({ depositCode: null, exitCode: null }))).toBeNull();
    expect(applicableCode(normalizeStepCodes({ depositCode: "<script>" }))).toBeNull();
    expect(applicableCode(normalizeStepCodes(null))).toBeNull();
    expect(groupCode("123456")).toBe("123 456");
  });
  it("les personnes du colis : seuls les livreurs peuvent recevoir un code de dépôt ou de sortie", () => {
    const p = normalizeParties({ deliveryId: "d", needId: "n", status: "IN_TRANSIT", myRoles: ["RELAY"], others: [
      { key: "u1", role: "FREELANCER", name: " Paul " }, { key: "u2", role: "RECIPIENT", name: "Awa" }, { key: "", role: "CLIENT", name: "?" } ] });
    expect(p.others).toHaveLength(2);
    expect(couriersOf(p)).toEqual([{ key: "u1", role: "FREELANCER", name: "Paul" }]);
  });
});

describe("messages du colis", () => {
  it("un message CODE n'expose jamais le code, quoi que le serveur envoie", () => {
    const m = normalizeParcelMessage({ id: "m1", kind: "CODE", content: "987654", senderId: "u1", createdAt: "2026-12-24T10:00:00Z", sender: { firstName: "Paul", lastName: "N", role: "FREELANCER" } });
    expect(m.content).toBe("[code]");
    expect(m.senderName).toBe("Paul N");
    const ev = parseMessageEvent(JSON.stringify({ type: "message", message: { id: "m2", kind: "CODE", content: "111111" } }));
    expect(ev?.content).toBe("[code]");
    expect(JSON.stringify([m, ev])).not.toMatch(/987654|111111/);
  });
  it("fusion sans doublon, ordre chronologique ; événements étrangers ou corrompus ignorés", () => {
    const a = normalizeParcelMessage({ id: "a", content: "1", createdAt: "2026-12-24T10:00:00Z" });
    const b = normalizeParcelMessage({ id: "b", content: "2", createdAt: "2026-12-24T09:00:00Z" });
    expect(mergeParcelMessages([a], [b, { ...a, content: "1 bis" }]).map((m) => [m.id, m.content])).toEqual([["b", "2"], ["a", "1 bis"]]);
    expect(parseMessageEvent(JSON.stringify({ type: "typing", actorId: "x" }))).toBeNull();
    expect(parseMessageEvent("pas du json")).toBeNull();
  });
  it("révélation : le code n'existe que pour une étape ouverte", () => {
    expect(normalizeRevealed({ messageId: "m", deliveryId: "d", kind: "DELIVERY", state: "OPEN", code: "123456" })).toMatchObject({ kind: "DELIVERY", state: "OPEN", code: "123456" });
    expect(normalizeRevealed({ messageId: "m", kind: "EXIT", state: "DONE", code: "123456" }).code).toBeNull();
  });
});

describe("refus de l'envoi d'un code", () => {
  it("chaque code stable du Core a sa phrase", () => {
    const k = (status: number, code: string) => parcelCodeErrorKey(err(status, { code }));
    expect(k(409, "REMOTE_SEND_NOT_ACKNOWLEDGED")).toBe("parcel.err.remote_not_acknowledged");
    expect(k(403, "WRONG_CODE_RECIPIENT")).toBe("parcel.err.wrong_code_recipient");
    expect(k(409, "RELAY_STEP_NOT_AVAILABLE")).toBe("parcel.err.step_not_available");
    expect(k(409, "STEP_ALREADY_DONE")).toBe("parcel.err.step_already_done");
    expect(k(409, "PARCEL_WITHOUT_NEED")).toBe("parcel.err.parcel_without_need");
    expect(k(404, "PARCEL_NOT_FOUND")).toBe("parcel.err.parcel_not_found");
    expect(parcelCodeErrorKey(err(undefined))).toBe("parcel.err.offline");
    expect(parcelCodeErrorKey(err(500))).toBe("parcel.err.generic");
  });
});

describe("durée du blocage : corps, puis en-tête Retry-After, puis message, puis 15 minutes", () => {
  const withHeaders = (headers: unknown, data?: unknown) => ({ response: { status: 429, data, headers } });
  it("l'en-tête sert quand le corps n'a pas de durée, quelle que soit la casse ou la forme (objet ou AxiosHeaders)", () => {
    expect(blockSecondsFrom(withHeaders({ "retry-after": "540" }, { code: "HANDOVER_CODE_BLOCKED" }))).toBe(540);
    expect(blockSecondsFrom(withHeaders({ "Retry-After": "61" }, {}))).toBe(61);
    expect(blockSecondsFrom(withHeaders({ get: (n: string) => (n.toLowerCase() === "retry-after" ? "120" : undefined) }, {}))).toBe(120);
  });
  it("le corps passe avant l'en-tête ; un en-tête illisible (date HTTP, zéro) retombe sur le message puis 15 minutes", () => {
    expect(blockSecondsFrom(withHeaders({ "retry-after": "540" }, { retryAfterSeconds: 300 }))).toBe(300);
    expect(blockSecondsFrom(withHeaders({ "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" }, { message: "réessayez dans 3 minute(s)" }))).toBe(180);
    expect(blockSecondsFrom(withHeaders({ "retry-after": "0" }, {}))).toBe(900);
  });
});

describe("« c'est moi » dans un fil : l'identifiant de la session (sub) fait foi", () => {
  const m = (senderId: string, senderRole = "") => ({ senderId, senderRole });
  it("face à une personne : tout ce qui ne vient pas d'elle est de mon côté (collègues du guichet compris)", () => {
    const courier = { key: "u-courier", role: "FREELANCER" };
    expect(isMine(m("u-courier", "FREELANCER"), courier, "me")).toBe(false);
    expect(isMine(m("me", "RELAY"), courier, "me")).toBe(true);
    expect(isMine(m("collegue", "RELAY"), courier, "me")).toBe(true);
  });
  it("face à un autre guichet (deux côtés RELAY) : seul mon identifiant dit que c'est moi", () => {
    const other = { key: "point-b", role: "RELAY" };
    expect(isMine(m("me", "RELAY"), other, "me")).toBe(true);
    expect(isMine(m("staff-b", "RELAY"), other, "me")).toBe(false);
  });
});
