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
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user, login: vi.fn() }), SESSION_UPDATED_EVENT: "x", USER_STORAGE_KEY: "k" }));
vi.mock("@/lib/sessionRefresh", () => ({ freshAccessToken: () => Promise.resolve("tok") }));
vi.mock("@/components/shell/WorkspaceDialog", () => ({ WorkspaceDialog: ({ onClose }: { onClose: () => void }) => <div role="dialog" onClick={onClose}>dialogue</div> }));

import { WorkContextBadge } from "@/components/shell/WorkContextBadge";
import { forgetWorkContextNames } from "@/lib/client/use-work-context";

const contexts = [{ tenantId: "t", organizationId: "org-1", organizationName: "Relais du Centre", organizationCode: "RC", agencies: [
  { agencyId: "ag-1", code: "YDE", name: "Yaoundé Centre", headquarter: true }, { agencyId: "ag-2", code: "DLA", name: "Douala Akwa", headquarter: false },
] }];
const fetchMock = vi.fn();
const session = (over: Record<string, unknown> = {}) => ({ id: "u1", via: "sso", organizationId: "org-1", agencyId: "ag-1", ...over });

beforeEach(() => {
  forgetWorkContextNames();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ contexts }) });
  vi.stubGlobal("fetch", fetchMock);
  auth.user = session();
});
afterEach(() => cleanup());

describe("WorkContextBadge", () => {
  it("montre l'organisation et l'agence de la session", async () => {
    render(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-org").textContent).toBe("Relais du Centre"));
    expect(screen.getByTestId("work-context-agency").textContent).toBe("Yaoundé Centre");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("se met à jour quand la session change de contexte, sans remonter la page", async () => {
    const { rerender } = render(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-agency").textContent).toBe("Yaoundé Centre"));
    auth.user = session({ agencyId: "ag-2" });
    rerender(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-agency").textContent).toBe("Douala Akwa"));
    // les noms sont déjà connus : pas de nouvelle lecture pour un simple changement d'agence
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sans agence : « toute l'organisation »", async () => {
    auth.user = session({ agencyId: undefined });
    render(<WorkContextBadge variant="panel" />);
    await waitFor(() => expect(screen.getByTestId("work-context-org").textContent).toBe("Relais du Centre"));
    expect(screen.getByTestId("work-context-agency").textContent).toBe("Toute l'organisation");
  });

  it("sans organisation : le dit", async () => {
    auth.user = session({ organizationId: undefined, agencyId: undefined });
    render(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context").textContent).toContain("Aucune organisation"));
  });

  it("une organisation créée depuis sur le portail (inconnue de la liste en mémoire) provoque une relecture", async () => {
    const { rerender } = render(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-org").textContent).toBe("Relais du Centre"));
    const fresh = [...contexts, { tenantId: "t", organizationId: "org-9", organizationName: "Nouvelle orga", organizationCode: null, agencies: [{ agencyId: "ag-9", code: null, name: "Nouvelle agence", headquarter: true }] }];
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ contexts: fresh }) });
    auth.user = session({ organizationId: "org-9", agencyId: "ag-9" });
    rerender(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-agency").textContent).toBe("Nouvelle agence"));
    expect(screen.getByTestId("work-context-org").textContent).toBe("Nouvelle orga");
  });

  it("lecture impossible : les identifiants du jeton plutôt que rien", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });
    auth.user = session({ organizationId: "1234567890", agencyId: "abcdefghij" });
    render(<WorkContextBadge />);
    await waitFor(() => expect(screen.getByTestId("work-context-org").textContent).toBe("12345678"));
    expect(screen.getByTestId("work-context-agency").textContent).toBe("abcdefgh");
  });

  it("session hors connexion unifiée ou absente : rien à montrer", () => {
    auth.user = session({ via: undefined });
    const { container } = render(<WorkContextBadge />);
    expect(container.innerHTML).toBe("");
    auth.user = null;
    const again = render(<WorkContextBadge />);
    expect(again.container.innerHTML).toBe("");
  });

  it("un clic ouvre « Changer d'organisation »", async () => {
    render(<WorkContextBadge />);
    await waitFor(() => screen.getByTestId("work-context-org"));
    await act(async () => { fireEvent.click(screen.getByTestId("work-context")); });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
