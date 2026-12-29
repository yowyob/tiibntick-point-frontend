// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
const service = vi.hoisted(() => ({ getMyAccount: vi.fn() }));
vi.mock("@/services/accountService", () => service);

import { AccountProvider, useAccount } from "@/context/AccountContext";
import { emitRefusal, readRefusal } from "@/lib/account";

function Probe() {
  const a = useAccount();
  return <p data-testid="p">{[a.account?.status ?? "none", a.account?.statusReason ?? "", a.stale ? "stale" : "fresh", a.loading ? "loading" : "idle", a.error ? "error" : "ok"].join("|")}</p>;
}
const text = () => screen.getByTestId("p").textContent;
const banned = { response: { status: 403, data: { code: "ACCOUNT_BANNED", reason: "Fraude", until: null } } };

beforeEach(() => { service.getMyAccount.mockReset(); localStorage.clear(); });
afterEach(() => cleanup());

describe("AccountProvider", () => {
  it("compte banni : la lecture du statut est refusée à son tour, le refus suffit — une seule lecture, pas de boucle", async () => {
    // Comme l'intercepteur axios : le refus 403 est annoncé, puis l'erreur continue son chemin.
    service.getMyAccount.mockImplementation(async () => { emitRefusal(readRefusal(banned)!); throw banned; });
    render(<AccountProvider><Probe /></AccountProvider>);
    await waitFor(() => expect(text()).toContain("BANNED|Fraude"));
    await new Promise((r) => setTimeout(r, 150));
    expect(service.getMyAccount).toHaveBeenCalledTimes(1);
    expect(text()).toContain("fresh|idle|ok");
  });

  it("panne sans statut gardé : erreur affichable (et non un silence) ; relire la rétablit", async () => {
    service.getMyAccount.mockRejectedValueOnce({ response: { status: 503 } });
    let refresh: () => Promise<void> = async () => {};
    function Grab() { refresh = useAccount().refresh; return null; }
    render(<AccountProvider><Probe /><Grab /></AccountProvider>);
    await waitFor(() => expect(text()).toContain("none|"));
    await waitFor(() => expect(text()).toContain("idle|error"));
    service.getMyAccount.mockResolvedValueOnce({ userId: "u1", status: "ACTIVE", identityVerified: false, identityStatus: "PENDING" });
    await act(async () => { await refresh(); });
    expect(text()).toContain("ACTIVE");
    expect(text()).toContain("ok");
  });

  it("hors ligne avec un statut gardé : on le montre, marqué périmé", async () => {
    localStorage.setItem("tnt.account.v1", JSON.stringify({ userId: "u1", status: "SUSPENDED", statusReason: "Retards", identityVerified: false, identityStatus: "PENDING", fetchedAt: "2026-12-24T10:00:00Z" }));
    service.getMyAccount.mockRejectedValue({ code: "ERR_NETWORK" });
    render(<AccountProvider><Probe /></AccountProvider>);
    await waitFor(() => expect(text()).toContain("SUSPENDED|Retards|stale"));
  });
});
