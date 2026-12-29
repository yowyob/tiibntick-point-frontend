// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// framer-motion observe la visibilité des blocs : jsdom n'a pas d'IntersectionObserver.
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });

// Les textes sont rendus « clé|paramètres » pour vérifier ce qui est dit sans dépendre du catalogue.
vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}|${JSON.stringify(params)}` : key),
  useI18n: () => ({ language: "fr" }),
}));
const account = vi.hoisted(() => ({ value: { account: null, stale: false, loading: false, error: undefined, refusal: null, dismissRefusal: vi.fn(), refresh: vi.fn() } as Record<string, unknown> }));
vi.mock("@/context/AccountContext", () => ({ useAccount: () => account.value }));
const service = vi.hoisted(() => ({ sendSupportMessage: vi.fn(), submitIdentityDocument: vi.fn(), IDENTITY_DOCUMENT_TYPES: ["NATIONAL_ID", "PASSPORT"] }));
vi.mock("@/services/accountService", () => service);

import { AccountNotice } from "@/components/account/AccountNotice";
import { SupportMessageDialog } from "@/components/account/SupportMessageDialog";
import { IdentityCard } from "@/components/account/IdentityCard";

const base = { userId: "u1", identityVerified: false, identityStatus: "PENDING" };
beforeEach(() => { service.sendSupportMessage.mockReset(); service.submitIdentityDocument.mockReset(); account.value = { account: null, stale: false, loading: false, error: undefined, refusal: null, dismissRefusal: vi.fn(), refresh: vi.fn() }; });
afterEach(() => cleanup());

describe("AccountNotice", () => {
  it("n'affiche rien pour un compte actif", () => {
    account.value.account = { ...base, status: "ACTIVE" };
    const { container } = render(<AccountNotice />);
    expect(container.innerHTML).toBe("");
  });

  it("compte suspendu : titre avec la fin, motif, aide, et l'écriture au support reste ouverte", () => {
    account.value.account = { ...base, status: "SUSPENDED", statusReason: "Retards", statusUntil: "2027-01-05T10:00:00Z" };
    render(<AccountNotice />);
    expect(screen.getByRole("alert").textContent).toContain("account.banner.suspended|");
    expect(screen.getByRole("alert").textContent).toContain("Retards");
    expect(screen.getByText("account.banner.blocked_help")).toBeTruthy();
    expect(screen.getByRole("button", { name: "account.support.open" })).toBeTruthy();
  });

  it("suspension sans date de fin : phrase sans date", () => {
    account.value.account = { ...base, status: "SUSPENDED", statusUntil: null };
    render(<AccountNotice />);
    expect(screen.getByText("account.banner.suspended_open")).toBeTruthy();
  });

  it("identité exigée sur une opération de relais : message du périmètre, bouton de vérification, fermeture", () => {
    const onVerify = vi.fn();
    account.value.refusal = { kind: "IDENTITY", code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" };
    render(<AccountNotice onVerifyIdentity={onVerify} />);
    expect(screen.getByText("account.identity_required.body_relay_ops")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "account.identity_required.action" }));
    expect(onVerify).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "account.close" }));
    expect(account.value.dismissRefusal).toHaveBeenCalled();
  });
});

describe("SupportMessageDialog", () => {
  it("409 : message clair, la saisie reste, rien n'est renvoyé tout seul", async () => {
    service.sendSupportMessage.mockRejectedValue({ response: { status: 409 } });
    render(<SupportMessageDialog open onOpenChange={() => {}} />);
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Je conteste" } });
    fireEvent.click(screen.getByRole("button", { name: "account.support.send" }));
    await waitFor(() => expect(screen.getByText("account.support.too_many")).toBeTruthy());
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Je conteste");
    expect(service.sendSupportMessage).toHaveBeenCalledTimes(1);
  });

  it("succès : confirmation, plus de champ", async () => {
    service.sendSupportMessage.mockResolvedValue(undefined);
    render(<SupportMessageDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByRole("button", { name: "account.support.send" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("account.support.sent"));
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("IdentityCard", () => {
  it("à faire : choix du type et de la pièce, envoi puis relecture du statut ; échec : message, fichier gardé", async () => {
    account.value.account = { ...base, status: "ACTIVE" };
    service.submitIdentityDocument.mockRejectedValueOnce({ response: { status: 500 } }).mockResolvedValueOnce(undefined);
    const { container } = render(<IdentityCard />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "cni.png", { type: "image/png" })] } });
    const send = screen.getByRole("button", { name: "account.identity.submit" });
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByText("account.identity.error")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "account.identity.submit" }));
    await waitFor(() => expect(account.value.refresh).toHaveBeenCalled());
    expect(service.submitIdentityDocument).toHaveBeenCalledTimes(2);
  });

  it("vérifiée : pas de formulaire", () => {
    account.value.account = { ...base, status: "ACTIVE", identityStatus: "VERIFIED", identityVerified: true };
    const { container } = render(<IdentityCard />);
    expect(container.querySelector("input[type=file]")).toBeNull();
    expect(screen.getByText("account.identity.verified_help")).toBeTruthy();
  });

  it("statut pas encore lu : squelette ; lecture en échec sans statut gardé : erreur avec « Réessayer » qui relit", () => {
    const { container, rerender } = render(<IdentityCard />);
    expect(container.querySelector("[aria-busy=true]")).toBeTruthy();
    account.value.error = { response: { status: 503 } };
    rerender(<IdentityCard />);
    fireEvent.click(screen.getByRole("button", { name: /ui.states.error.retry/ }));
    expect(account.value.refresh).toHaveBeenCalled();
  });

  it("statut reconstitué d'un refus (banni) : l'état de l'identité est inconnu, aucun formulaire n'est proposé", () => {
    account.value.account = { ...base, status: "BANNED", partial: true };
    const { container } = render(<IdentityCard />);
    expect(container.querySelector("input[type=file]")).toBeNull();
    expect(container.innerHTML).toBe("");
  });
});
