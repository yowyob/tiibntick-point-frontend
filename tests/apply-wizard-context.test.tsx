// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });

vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => {
    if (key === "workspace.whole_org") return "Toute l'organisation";
    if (key === "workcontext.none") return "Aucune organisation";
    return params ? `${key}|${JSON.stringify(params)}` : key;
  },
  useI18n: () => ({ language: "fr" }),
}));
const auth = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user, loading: false, login: vi.fn() }), SESSION_UPDATED_EVENT: "x", USER_STORAGE_KEY: "k" }));
vi.mock("@/lib/sessionRefresh", () => ({ freshAccessToken: () => Promise.resolve("tok") }));
vi.mock("@/components/shell/WorkspaceDialog", () => ({ WorkspaceDialog: () => <div role="dialog">dialogue</div> }));
vi.mock("@/components/shell/ConsoleLink", () => ({ ConsoleLink: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="map" /> }));
vi.mock("@/components/PlaceSearch", () => ({ PlaceSearch: () => null }));
vi.mock("@/services/maps", () => ({ reverseGeocode: vi.fn() }));
const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios", () => ({ default: { post } }));

import ApplyWizard from "@/components/relay/ApplyWizard";
import { forgetWorkContextNames } from "@/lib/client/use-work-context";

const contexts = [{ tenantId: "t", organizationId: "org-1", organizationName: "Relais du Centre", organizationCode: "RC", agencies: [
  { agencyId: "ag-1", code: "YDE", name: "Yaoundé Centre", headquarter: true }, { agencyId: "ag-2", code: "DLA", name: "Douala Akwa", headquarter: false },
] }];
const session = (over: Record<string, unknown> = {}) => ({ id: "u1", via: "sso", organizationId: "org-1", agencyId: "ag-1", firstName: "Awa", lastName: "Ndiaye", phone: "677000000", email: "awa@example.com", ...over });
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const type = (el: Element, value: string) => act(async () => { fireEvent.change(el, { target: { value } }); });

beforeEach(() => {
  forgetWorkContextNames();
  post.mockReset();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ contexts }) }));
  auth.user = session();
});
afterEach(() => cleanup());

const context = () => `${screen.getByTestId("work-context-org").textContent} › ${screen.getByTestId("work-context-agency").textContent}`;

describe("candidature : le rattachement reste visible à chaque étape", () => {
  it("montre l'organisation et l'agence dès la première étape, puis les garde jusqu'au récapitulatif et à la fin", async () => {
    post.mockResolvedValue({ data: {} });
    render(<ApplyWizard />);
    await waitFor(() => expect(context()).toBe("Relais du Centre › Yaoundé Centre"));
    expect(screen.getByText("apply.context.title")).toBeTruthy();

    // étape 1 → 2 → 3 → récapitulatif
    await type(document.querySelectorAll("input")[4], "Boutique Awa");
    await click("apply.next");
    // les étapes se succèdent avec une animation de sortie : on attend la suivante
    await waitFor(() => expect(screen.getByText("apply.search")).toBeTruthy());
    expect(context()).toBe("Relais du Centre › Yaoundé Centre");
    const inputs = document.querySelectorAll("input");
    await type(inputs[0], "Rue de la gare");
    await type(inputs[3], "Yaoundé");
    await click("apply.next");
    await waitFor(() => expect(screen.getByText("apply.capacity")).toBeTruthy());
    expect(context()).toBe("Relais du Centre › Yaoundé Centre");
    await click("apply.next");
    await waitFor(() => expect(screen.getByText("apply.attached")).toBeTruthy());
    expect(screen.getByText("Relais du Centre › Yaoundé Centre")).toBeTruthy();

    await click("apply.submit");
    await waitFor(() => expect(screen.getByTestId("apply-done-context").textContent).toContain("Relais du Centre › Yaoundé Centre"));
  });

  it("suit un changement de contexte en cours de route (le bandeau et le récapitulatif changent)", async () => {
    const { rerender } = render(<ApplyWizard />);
    await waitFor(() => expect(context()).toBe("Relais du Centre › Yaoundé Centre"));
    auth.user = session({ agencyId: "ag-2" });
    rerender(<ApplyWizard />);
    await waitFor(() => expect(context()).toBe("Relais du Centre › Douala Akwa"));
  });

  it("organisation sans agence choisie : avertit qu'il faut en choisir une avant de candidater", async () => {
    auth.user = session({ agencyId: undefined });
    render(<ApplyWizard />);
    await waitFor(() => expect(screen.getByTestId("work-context-agency").textContent).toBe("Toute l'organisation"));
    expect(screen.getByText("apply.context.no_agency")).toBeTruthy();
  });
});
