import { describe, expect, it } from "vitest";
import { displayName, displaySubline, isPlaceholderEmail, realEmail, splitName } from "@/lib/identity";
import { sessionFromSso } from "@/lib/server/sso/session";

const PLACEHOLDER = "user+f458824d-0926-415f-b8e7-d1d4395244fb@gofp.provisioned";

describe("identité montrée", () => {
  it("l'adresse technique du Core n'est jamais une adresse", () => {
    expect(isPlaceholderEmail(PLACEHOLDER)).toBe(true);
    expect(isPlaceholderEmail(` ${PLACEHOLDER.toUpperCase()} `)).toBe(true);
    expect(realEmail(PLACEHOLDER)).toBe("");
    expect(realEmail("jane@example.org")).toBe("jane@example.org");
  });

  it("le nom d'abord, puis l'identifiant du compte, jamais l'adresse technique", () => {
    expect(displayName({ firstName: "Jane", lastName: "Doe", email: PLACEHOLDER })).toBe("Jane Doe");
    expect(displayName({ firstName: "", lastName: "", username: "yow_npk", email: PLACEHOLDER })).toBe("yow_npk");
    expect(displayName({ email: PLACEHOLDER })).toBe("");
    expect(displayName({ email: "jane@example.org" })).toBe("jane");
  });

  it("sous le nom : @identifiant, sinon la vraie adresse, sinon rien", () => {
    expect(displaySubline({ firstName: "Jane", username: "jdoe", email: PLACEHOLDER })).toBe("@jdoe");
    expect(displaySubline({ firstName: "Jane", email: "jane@example.org" })).toBe("jane@example.org");
    expect(displaySubline({ firstName: "Jane", email: PLACEHOLDER })).toBe("");
    expect(displaySubline({ username: "jdoe" })).toBe("");
  });

  it("splitName", () => {
    expect(splitName("Jane  Van Doe")).toEqual({ firstName: "Jane", lastName: "Van Doe" });
  });
});

describe("session SSO", () => {
  const tokens = { accessToken: "a.b.c", refreshToken: null, expiresIn: 0, userId: "u1", tenantId: "t1", organizationId: null, agencyId: null } as never;

  it("un Core qui répond l'adresse technique : on montre l'adresse de secours du Kernel et l'identifiant", () => {
    const user = sessionFromSso(tokens, { username: "yow_npk", email: "yow_npk@yowyob.com", recoveryEmail: "npk@gmail.com" }, { id: "u1", firstName: "", lastName: "", email: PLACEHOLDER });
    expect(user.email).toBe("npk@gmail.com");
    expect(user.username).toBe("yow_npk");
    expect(displayName(user)).toBe("yow_npk");
  });

  it("sans adresse de secours : l'adresse de connexion ; jamais l'adresse technique", () => {
    const user = sessionFromSso(tokens, { username: "jdoe", email: "jdoe@yowyob.com" }, { email: PLACEHOLDER });
    expect(user.email).toBe("jdoe@yowyob.com");
    expect(sessionFromSso(tokens, { username: "x" }, { email: PLACEHOLDER }).email).toBe("");
  });

  it("le nom du Core l'emporte, à défaut celui du Kernel", () => {
    expect(sessionFromSso(tokens, { fullName: "Kern El" }, { firstName: "Jane", lastName: "Doe" }).firstName).toBe("Jane");
    expect(sessionFromSso(tokens, { fullName: "Kern El" }, null)).toMatchObject({ firstName: "Kern", lastName: "El" });
  });
});
