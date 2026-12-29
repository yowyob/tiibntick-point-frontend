import { beforeEach, describe, expect, it, vi } from "vitest";
import { canWrite, clearAccount, isSanctioned, loadAccount, readRefusal, saveAccount, toMyAccount } from "@/lib/account";

const forbidden = (data: unknown) => ({ response: { status: 403, data } });

describe("lib/account — refus du Core", () => {
  it("reconnaît un compte banni, suspendu ou restreint avec son motif et sa fin", () => {
    expect(readRefusal(forbidden({ status: 403, code: "ACCOUNT_BANNED", reason: "Fraude", until: null, support: "/x" })))
      .toEqual({ kind: "ACCOUNT", code: "ACCOUNT_BANNED", status: "BANNED", reason: "Fraude", until: null });
    expect(readRefusal(forbidden({ code: "ACCOUNT_SUSPENDED", reason: "Insultes", until: "2027-01-05T10:00:00Z" })))
      .toMatchObject({ kind: "ACCOUNT", status: "SUSPENDED", until: "2027-01-05T10:00:00Z" });
    expect(readRefusal(forbidden({ code: "ACCOUNT_RESTRICTED", reason: "" }))).toMatchObject({ status: "RESTRICTED", reason: undefined });
  });

  it("reconnaît l'identité à vérifier, que le code soit à la racine ou dans les propriétés du problème", () => {
    expect(readRefusal(forbidden({ code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" }))).toEqual({ kind: "IDENTITY", code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" });
    expect(readRefusal(forbidden({ properties: { code: "IDENTITY_REQUIRED", scope: "DELIVERY" } }))).toMatchObject({ kind: "IDENTITY", scope: "DELIVERY" });
  });

  it("ignore tout autre refus ou erreur", () => {
    expect(readRefusal(forbidden({ message: "Access denied" }))).toBeNull();
    expect(readRefusal({ response: { status: 401, data: { code: "ACCOUNT_BANNED" } } })).toBeNull();
    expect(readRefusal({ response: { status: 500 } })).toBeNull();
    expect(readRefusal(new Error("réseau"))).toBeNull();
    expect(readRefusal(null)).toBeNull();
  });
});

describe("lib/account — statut de la personne", () => {
  it("lit l'enveloppe du Core ou l'objet nu, valeurs inconnues ramenées au plus prudent", () => {
    const wrapped = toMyAccount({ status: "SUCCESS", data: { userId: "u1", status: "SUSPENDED", statusReason: "Retards", statusUntil: "2027-01-05T10:00:00Z", identityVerified: false, identityStatus: "UNDER_REVIEW" } });
    expect(wrapped).toMatchObject({ userId: "u1", status: "SUSPENDED", statusReason: "Retards", identityStatus: "UNDER_REVIEW", identityVerified: false });
    expect(toMyAccount({ userId: "u2", status: "ACTIVE", identityVerified: true, identityStatus: "VERIFIED" })).toMatchObject({ userId: "u2", status: "ACTIVE", identityVerified: true });
    expect(toMyAccount({ data: { userId: "u3", status: "WEIRD", identityStatus: "WEIRD" } })).toMatchObject({ status: "ACTIVE", identityStatus: "PENDING" });
  });

  it("une personne sanctionnée ne peut plus écrire ; une personne active si", () => {
    expect(canWrite({ status: "ACTIVE" })).toBe(true);
    expect(canWrite(null)).toBe(true);
    for (const status of ["RESTRICTED", "SUSPENDED", "BANNED"] as const) {
      expect(isSanctioned({ status })).toBe(true);
      expect(canWrite({ status })).toBe(false);
    }
  });
});

describe("lib/account — dernier statut daté", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });

  it("garde le statut avec sa date de lecture, et ne le rend qu'à la même personne", () => {
    saveAccount(toMyAccount({ userId: "u1", status: "BANNED", statusReason: "Fraude" }), new Date("2026-12-24T10:00:00Z"));
    expect(loadAccount("u1")).toMatchObject({ status: "BANNED", fetchedAt: "2026-12-24T10:00:00.000Z" });
    expect(loadAccount("u2")).toBeNull();
    clearAccount();
    expect(loadAccount("u1")).toBeNull();
  });

  it("un stockage corrompu ou refusé ne casse rien", () => {
    store.set("tnt.account.v1", "{pas du json");
    expect(loadAccount("u1")).toBeNull();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} });
    expect(() => saveAccount(toMyAccount({ userId: "u1" }))).not.toThrow();
  });
});
