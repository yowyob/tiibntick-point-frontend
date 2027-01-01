// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
vi.mock("@/components/shell/WorkspaceDialog", () => ({ WorkspaceDialog: () => null }));
vi.mock("@/components/shell/ConsoleLink", () => ({ ConsoleLink: () => null }));
vi.mock("@/lib/client/use-query", () => ({ useQuery: () => ({ data: { relayPoints: [], currentRelayPointId: null, fullName: "Awa" }, loading: false, error: undefined, reload: vi.fn() }) }));
vi.mock("@/services/managerService", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getExpected: vi.fn(), getSchedule: vi.fn(), getVisuals: vi.fn(), getMe: vi.fn(), getParcels: vi.fn(), getPricing: vi.fn(), getStorage: vi.fn(), setPointActive: vi.fn(), switchToPoint: vi.fn() }));
vi.mock("@/services/teamService", () => ({ myPlace: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import ManagerPage from "@/app/rp-manager/page";
import { forgetWorkContextNames } from "@/lib/client/use-work-context";

const contexts = [{ tenantId: "t", organizationId: "org-1", organizationName: "Relais du Centre", organizationCode: "RC", agencies: [{ agencyId: "ag-1", code: "YDE", name: "Yaoundé Centre", headquarter: true }] }];
const session = (over: Record<string, unknown> = {}) => ({ id: "u1", via: "sso", organizationId: "org-1", agencyId: "ag-1", ...over });

beforeEach(() => {
  forgetWorkContextNames();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ contexts }) }));
  auth.user = session();
});
afterEach(() => cleanup());

describe("« Mes points » sans point relais", () => {
  it("dit l'organisation et l'agence, et qu'il faut candidater pour y associer un point", async () => {
    render(<ManagerPage />);
    await waitFor(() => expect(screen.getByText(/manager\.empty\.text_context/).textContent).toContain('"organization":"Relais du Centre","agency":"Yaoundé Centre"'));
    expect(screen.getByText("manager.empty.title")).toBeTruthy();
    expect(screen.getByTestId("work-context-panel")).toBeTruthy();
  });

  it("organisation sans agence : demande d'en choisir une avant de candidater", async () => {
    auth.user = session({ agencyId: undefined });
    render(<ManagerPage />);
    await waitFor(() => expect(screen.getByText(/manager\.empty\.text_org/).textContent).toContain("Relais du Centre"));
  });

  it("sans organisation : le texte d'origine, avec l'invitation à créer son espace", async () => {
    auth.user = session({ organizationId: undefined, agencyId: undefined });
    render(<ManagerPage />);
    await waitFor(() => expect(screen.getByText("manager.empty.text")).toBeTruthy());
    expect(screen.getByText("console.need.title")).toBeTruthy();
  });
});
