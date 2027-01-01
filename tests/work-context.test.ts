import { describe, expect, it } from "vitest";
import { agencyLabel, organizationLabel, resolveWorkContext, type ContextOrganization } from "@/lib/workContext";

const contexts: ContextOrganization[] = [
  { tenantId: "t", organizationId: "org-1", organizationName: "Relais du Centre", organizationCode: "RC", agencies: [
    { agencyId: "ag-1", code: "YDE", name: "Yaoundé Centre", headquarter: true },
    { agencyId: "ag-2", code: "BIY", name: null, headquarter: false },
  ] },
  { tenantId: "t", organizationId: "org-2", organizationName: null, organizationCode: "GEX", agencies: [] },
];

describe("resolveWorkContext", () => {
  it("donne les noms de l'organisation et de l'agence du jeton", () => {
    expect(resolveWorkContext(contexts, { organizationId: "org-1", agencyId: "ag-1" })).toMatchObject({ hasOrganization: true, hasAgency: true, organizationName: "Relais du Centre", agencyName: "Yaoundé Centre", named: true });
  });
  it("sans agence dans le jeton : toute l'organisation", () => {
    expect(resolveWorkContext(contexts, { organizationId: "org-1" })).toMatchObject({ hasOrganization: true, hasAgency: false, agencyName: null });
  });
  it("une agence sans nom prend son code, une organisation sans nom son code", () => {
    expect(resolveWorkContext(contexts, { organizationId: "org-1", agencyId: "ag-2" }).agencyName).toBe("BIY");
    expect(resolveWorkContext(contexts, { organizationId: "org-2" }).organizationName).toBe("GEX");
  });
  it("sans organisation dans le jeton", () => {
    expect(resolveWorkContext(contexts, {})).toMatchObject({ hasOrganization: false, hasAgency: false, organizationName: null, named: true });
  });
  it("noms pas encore lus ou organisation inconnue : identifiants seulement", () => {
    const unread = resolveWorkContext(undefined, { organizationId: "org-1", agencyId: "ag-1" });
    expect(unread).toMatchObject({ hasOrganization: true, hasAgency: true, organizationName: null, named: false });
    expect(organizationLabel(unread, "11111111-2222")).toBe("11111111");
    expect(agencyLabel(unread, "aaaaaaaa-bbbb")).toBe("aaaaaaaa");
    expect(resolveWorkContext(contexts, { organizationId: "inconnue" }).named).toBe(false);
  });
  it("une agence ne se lit que dans l'organisation du jeton (pas celle d'une autre)", () => {
    expect(resolveWorkContext(contexts, { organizationId: "org-2", agencyId: "ag-1" }).agencyName).toBeNull();
  });
});
