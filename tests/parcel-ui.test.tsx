// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}|${Object.values(params).join(",")}` : key),
  useI18n: () => ({ language: "fr" }),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const svc = vi.hoisted(() => ({
  revealHandoverCodes: vi.fn(), getParcelParties: vi.fn(), sendParcelCode: vi.fn(), revealParcelCode: vi.fn(),
  listParcelMessages: vi.fn(), postParcelMessage: vi.fn(), openParcelStream: vi.fn(() => () => {}), searchCouriers: vi.fn(),
}));
vi.mock("@/services/parcelCodeService", () => svc);
const manager = vi.hoisted(() => ({ deposit: vi.fn(), pickup: vi.fn() }));
vi.mock("@/services/managerService", () => manager);

import { CounterCodes } from "@/components/parcel/CounterCodes";
import { SendCodeDialog } from "@/components/parcel/SendCodeDialog";
import { CodeBubble } from "@/components/parcel/CodeBubble";
import { ParcelChat } from "@/components/parcel/ParcelChat";
import { HandoverDialog } from "@/components/console/HandoverDialog";
import { UnretrievedParcels } from "@/components/console/UnretrievedParcels";
import { RecipientCard } from "@/components/parcel/RecipientCard";
import { forgetBlock } from "@/lib/parcelCodes";

const PARTIES = { deliveryId: "d1", needId: "n1", status: "IN_TRANSIT", myRoles: ["RELAY"], others: [{ key: "u-courier", role: "FREELANCER", name: "Paul Courier" }, { key: "u-recipient", role: "RECIPIENT", name: "Awa" }] };
const err = (status: number, data?: unknown) => ({ response: { status, data } });

beforeEach(() => { Object.values(svc).forEach((m) => (m as ReturnType<typeof vi.fn>).mockReset()); svc.openParcelStream.mockImplementation(() => () => {}); manager.deposit.mockReset(); manager.pickup.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("CounterCodes : le code du guichet, masqué par défaut", () => {
  it("rien n'est lu ni affiché avant le clic ; le code apparaît, se copie, se masque et disparaît de la page", async () => {
    svc.revealHandoverCodes.mockResolvedValue({ deliveryId: "d1", status: "IN_TRANSIT", depositCode: "123456", exitCode: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { container } = render(<CounterCodes pointId="p-1" packetId="n1" onSend={() => {}} />);
    expect(svc.revealHandoverCodes).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain("123");
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByTestId("revealed-code").textContent).toBe("123 456"));
    expect(svc.revealHandoverCodes).toHaveBeenCalledWith("p-1", "n1");
    await waitFor(() => expect(screen.getByText("parcel.codes.deposit_title", { selector: "h3" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.copy/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("123456"));
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.hide/ }));
    expect(container.textContent).not.toContain("123");
    expect(container.textContent).not.toContain("456");
  });

  it("l'émission explicite est signalée : « code créé à l'instant » seulement quand le Core dit issuedNow", async () => {
    svc.revealHandoverCodes.mockResolvedValueOnce({ deliveryId: "d1", status: "IN_TRANSIT", depositCode: "123456", exitCode: null, issuedNow: true });
    render(<CounterCodes pointId="p-1" packetId="n1" onSend={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByTestId("code-issued-now")).toBeTruthy());
    cleanup();
    svc.revealHandoverCodes.mockResolvedValueOnce({ deliveryId: "d1", status: "IN_TRANSIT", depositCode: "123456", exitCode: null, issuedNow: false });
    render(<CounterCodes pointId="p-1" packetId="n1" onSend={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByTestId("revealed-code")).toBeTruthy());
    expect(screen.queryByTestId("code-issued-now")).toBeNull();
  });

  it("le code de sortie est annoncé comme tel ; « envoyer » reste fermé tant qu'on ne sait pas lequel s'applique, puis part avec le bon genre", async () => {
    svc.revealHandoverCodes.mockResolvedValue({ deliveryId: "d1", status: "AT_RELAY", depositCode: null, exitCode: "654321" });
    const onSend = vi.fn();
    render(<CounterCodes pointId="p-1" packetId="n1" onSend={onSend} />);
    const send = screen.getByRole("button", { name: /parcel.codes.send$/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByTestId("revealed-code")).toBeTruthy());
    await waitFor(() => expect((screen.getByRole("button", { name: /parcel.codes.send$/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: /parcel.codes.send$/ }));
    expect(onSend).toHaveBeenCalledWith("EXIT");
  });

  it("aucun code applicable : message clair ; refus d'identité : erreur dans la zone avec « Réessayer », sans rejeu automatique", async () => {
    svc.revealHandoverCodes.mockResolvedValueOnce({ deliveryId: "d1", status: "DELIVERED", depositCode: null, exitCode: null });
    render(<CounterCodes pointId="p-1" packetId="n1" onSend={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByText("parcel.codes.none_title")).toBeTruthy());
    cleanup();
    svc.revealHandoverCodes.mockRejectedValueOnce(err(403, { code: "IDENTITY_REQUIRED" })).mockResolvedValueOnce({ depositCode: "111222" });
    render(<CounterCodes pointId="p-1" packetId="n1" onSend={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByText("parcel.err.identity")).toBeTruthy());
    expect(svc.revealHandoverCodes).toHaveBeenCalledTimes(2); // une lecture par cas : la lecture refusée n'est pas rejouée toute seule
  });
});

describe("SendCodeDialog : avertissement, choix dans la liste, confirmation", () => {
  const renderIt = (kind: "DEPOSIT" | "EXIT" = "DEPOSIT") => render(<SendCodeDialog open kind={kind} parcelId="n1" relayPointId="p-1" onClose={() => {}} onOpenThread={vi.fn()} />);

  it("l'avertissement s'affiche d'abord ; seuls les livreurs sont proposés ; envoi impossible sans choix ni confirmation", async () => {
    svc.getParcelParties.mockResolvedValue(PARTIES);
    renderIt();
    expect(screen.getByText("parcel.send.warning")).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText("Paul Courier")).toBeTruthy());
    expect(screen.queryByText("Awa")).toBeNull();
    const submit = screen.getByRole("button", { name: "parcel.send.cta" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Paul Courier"));
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(submit.disabled).toBe(false);
  });

  it("envoi : remoteAcknowledged=true, bouton occupé, confirmation et accès à la conversation", async () => {
    svc.getParcelParties.mockResolvedValue(PARTIES);
    let done!: (v: unknown) => void;
    svc.sendParcelCode.mockReturnValue(new Promise((r) => { done = r; }));
    renderIt("DEPOSIT");
    await waitFor(() => screen.getByLabelText("Paul Courier"));
    fireEvent.click(screen.getByLabelText("Paul Courier"));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "parcel.send.cta" }));
    expect((screen.getByRole("button", { name: "parcel.send.cta" }) as HTMLButtonElement).disabled).toBe(true);
    expect(svc.sendParcelCode).toHaveBeenCalledWith("n1", { kind: "DEPOSIT", toUserId: "u-courier", relayPointId: "p-1", remoteAcknowledged: true });
    await act(async () => done({ messageId: "m", deliveryId: "d1", with: "u-courier", kind: "DEPOSIT" }));
    expect(screen.getByText("parcel.send.done_title")).toBeTruthy();
    expect(screen.getByRole("button", { name: /parcel.send.open_thread/ })).toBeTruthy();
  });

  it("refus du Core : phrase lisible dans la fenêtre, choix gardés, pas de second appel tout seul", async () => {
    svc.getParcelParties.mockResolvedValue(PARTIES);
    svc.sendParcelCode.mockRejectedValue(err(409, { code: "RELAY_STEP_NOT_AVAILABLE" }));
    renderIt();
    await waitFor(() => screen.getByLabelText("Paul Courier"));
    fireEvent.click(screen.getByLabelText("Paul Courier"));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "parcel.send.cta" }));
    await waitFor(() => expect(screen.getByText("parcel.err.step_not_available")).toBeTruthy());
    expect((screen.getByLabelText("Paul Courier") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    expect(svc.sendParcelCode).toHaveBeenCalledTimes(1);
  });

  it("colis sans livreur : l'état vide l'explique ; lecture des personnes en échec : erreur avec « Réessayer »", async () => {
    svc.getParcelParties.mockResolvedValueOnce({ ...PARTIES, others: [PARTIES.others[1]] });
    renderIt();
    await waitFor(() => expect(screen.getByText("parcel.send.no_courier_title")).toBeTruthy());
    cleanup();
    svc.getParcelParties.mockRejectedValueOnce(err(500, { message: "panne" })).mockResolvedValueOnce(PARTIES);
    renderIt();
    await waitFor(() => screen.getByRole("button", { name: /ui.states.error.retry/ }));
    fireEvent.click(screen.getByRole("button", { name: /ui.states.error.retry/ }));
    await waitFor(() => expect(screen.getByLabelText("Paul Courier")).toBeTruthy());
  });
});

const HIT = { userId: "11111111-1111-4111-8111-111111111111", displayName: "Paul M.", photoUrl: null, availability: "AVAILABLE", rating: 4.5 };
const HIT2 = { userId: "22222222-2222-4222-8222-222222222222", displayName: "Paula K.", photoUrl: "https://img.test/k.jpg", availability: "PAUSED", rating: null };
const typeQuery = (value: string) => fireEvent.change(screen.getByLabelText("parcel.courier.search_label"), { target: { value } });

describe("code de sortie : le livreur suivant se CHERCHE (jamais un identifiant saisi)", () => {
  const renderExit = () => render(<SendCodeDialog open kind="EXIT" parcelId="n1" relayPointId="p-1" onClose={() => {}} onOpenThread={vi.fn()} />);
  beforeEach(() => { svc.getParcelParties.mockResolvedValue(PARTIES); });

  it("état de départ : consigne (rien de tapé), aucun appel ; la liste des personnes du colis n'est pas proposée", async () => {
    renderExit();
    expect(screen.getByText("parcel.courier.idle_title")).toBeTruthy();
    expect(screen.queryByLabelText("Paul Courier")).toBeNull();
    expect(svc.searchCouriers).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "parcel.send.cta" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("trop court (moins de 3 caractères) : message tout de suite, aucun appel ; à 3 caractères la recherche part avec le point et le texte", async () => {
    svc.searchCouriers.mockResolvedValue([HIT]);
    renderExit();
    typeQuery("Pa");
    expect(screen.getByText("parcel.courier.too_short|3")).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
    expect(svc.searchCouriers).not.toHaveBeenCalled();
    typeQuery("Pau");
    await waitFor(() => expect(svc.searchCouriers).toHaveBeenCalledTimes(1));
    expect(svc.searchCouriers.mock.calls[0].slice(0, 2)).toEqual(["p-1", "Pau"]);
    await waitFor(() => expect(screen.getByText("Paul M.")).toBeTruthy());
  });

  it("résultats : nom, disponibilité, note (jamais de téléphone) ; choix → carte « choisi » ; envoi avec l'identifiant du résultat, bouton occupé, confirmation", async () => {
    svc.searchCouriers.mockResolvedValue([{ ...HIT, phone: "+237600000000" }, HIT2]);
    let done!: (v: unknown) => void;
    svc.sendParcelCode.mockReturnValue(new Promise((r) => { done = r; }));
    const { container } = renderExit();
    typeQuery("Paul");
    await waitFor(() => expect(screen.getByText("Paul M.")).toBeTruthy());
    expect(screen.getByText("parcel.courier.available")).toBeTruthy();
    expect(screen.getByText("parcel.courier.paused")).toBeTruthy();
    expect(screen.getByText("parcel.courier.no_rating")).toBeTruthy();
    expect(container.textContent).not.toContain("237600000000");
    fireEvent.click(screen.getByLabelText(/Paul M\./));
    expect(screen.getByTestId("picked-courier").textContent).toContain("Paul M.");
    const submit = () => screen.getByRole("button", { name: "parcel.send.cta" }) as HTMLButtonElement;
    expect(submit().disabled).toBe(true); // pas encore confirmé
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submit());
    expect(submit().disabled).toBe(true);
    expect(svc.sendParcelCode).toHaveBeenCalledTimes(1);
    expect(svc.sendParcelCode).toHaveBeenCalledWith("n1", { kind: "EXIT", toUserId: HIT.userId, relayPointId: "p-1", remoteAcknowledged: true });
    await act(async () => done({ messageId: "m", deliveryId: "d1", with: HIT.userId, kind: "EXIT" }));
    expect(screen.getByText("parcel.send.done_title")).toBeTruthy();
    expect(screen.getByText("parcel.send.done_text_exit|Paul M.")).toBeTruthy();
    // ce livreur n'est pas encore une personne du colis : pas de conversation à ouvrir
    expect(screen.queryByRole("button", { name: /parcel.send.open_thread/ })).toBeNull();
  });

  it("le livreur choisi est aussi une personne du colis : « Ouvrir la conversation » est proposé", async () => {
    svc.getParcelParties.mockResolvedValue({ ...PARTIES, others: [{ key: HIT.userId, role: "FREELANCER", name: "Paul M." }] });
    svc.searchCouriers.mockResolvedValue([HIT]);
    svc.sendParcelCode.mockResolvedValue({ messageId: "m", deliveryId: "d1", with: HIT.userId, kind: "EXIT" });
    renderExit();
    typeQuery("Paul");
    await waitFor(() => screen.getByText("Paul M."));
    fireEvent.click(screen.getByLabelText(/Paul M\./));
    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(svc.getParcelParties).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "parcel.send.cta" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /parcel.send.open_thread/ })).toBeTruthy());
  });

  it("aucun résultat : état distinct du vide de départ, avec « Effacer la recherche » qui revient à la consigne", async () => {
    svc.searchCouriers.mockResolvedValue([]);
    renderExit();
    typeQuery("Zzzz");
    await waitFor(() => expect(screen.getByText("parcel.courier.none_title|Zzzz")).toBeTruthy());
    expect(screen.queryByText("parcel.courier.idle_title")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ui.states.search.clear/ }));
    expect(screen.getByText("parcel.courier.idle_title")).toBeTruthy();
    expect((screen.getByLabelText("parcel.courier.search_label") as HTMLInputElement).value).toBe("");
  });

  it("le Core répond SEARCH_TOO_SHORT : même état « trop court », sans erreur ; chargement : squelette", async () => {
    let fail!: (e: unknown) => void;
    svc.searchCouriers.mockReturnValue(new Promise((_, rej) => { fail = rej; }));
    renderExit();
    typeQuery("Pau");
    expect(screen.getByRole("status", { busy: true })).toBeTruthy(); // squelette dès la frappe, avant même l'appel
    await waitFor(() => expect(svc.searchCouriers).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status", { busy: true })).toBeTruthy(); // et pendant l'appel
    await act(async () => fail(err(400, { code: "SEARCH_TOO_SHORT" })));
    expect(screen.getByText("parcel.courier.too_short|3")).toBeTruthy();
    expect(screen.queryByText("parcel.courier.read_failed")).toBeNull();
  });

  it("erreur : phrase lisible avec « Réessayer », aucun rejeu automatique, le texte tapé est gardé ; le réessai relit puis affiche", async () => {
    svc.searchCouriers.mockRejectedValueOnce(err(403, { code: "IDENTITY_REQUIRED" })).mockResolvedValueOnce([HIT]);
    renderExit();
    typeQuery("Paul");
    await waitFor(() => expect(screen.getByText("parcel.courier.read_failed")).toBeTruthy());
    expect(screen.getByText("parcel.err.identity")).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    expect(svc.searchCouriers).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText("parcel.courier.search_label") as HTMLInputElement).value).toBe("Paul");
    fireEvent.click(screen.getByRole("button", { name: /ui.states.error.retry/ }));
    await waitFor(() => expect(screen.getByText("Paul M.")).toBeTruthy());
    expect(svc.searchCouriers).toHaveBeenCalledTimes(2);
  });

  it("refus de l'envoi : erreur dans la fenêtre, livreur et confirmation gardés, un seul appel ; « Changer » reprend la recherche", async () => {
    svc.searchCouriers.mockResolvedValue([HIT, HIT2]);
    svc.sendParcelCode.mockRejectedValue(err(403, { code: "WRONG_CODE_RECIPIENT" }));
    renderExit();
    typeQuery("Paul");
    await waitFor(() => screen.getByText("Paul M."));
    fireEvent.click(screen.getByLabelText(/Paul M\./));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "parcel.send.cta" }));
    await waitFor(() => expect(screen.getByText("parcel.err.wrong_code_recipient")).toBeTruthy());
    expect(svc.sendParcelCode).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("picked-courier").textContent).toContain("Paul M.");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "parcel.courier.change" }));
    expect(screen.queryByTestId("picked-courier")).toBeNull();
    expect((screen.getByRole("button", { name: "parcel.send.cta" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("CodeBubble : un message CODE n'affiche jamais le code de lui-même", () => {
  it("masqué → « Afficher le code » → lu en no-store → se re-masque", async () => {
    svc.revealParcelCode.mockResolvedValue({ messageId: "m1", deliveryId: "d1", kind: "DELIVERY", state: "OPEN", code: "246810" });
    const { container } = render(<CodeBubble messageId="m1" />);
    expect(container.textContent).not.toContain("246");
    expect(svc.revealParcelCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByTestId("revealed-code").textContent).toBe("246 810"));
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.hide/ }));
    expect(container.textContent).not.toContain("246");
  });

  it("étape terminée : « Étape terminée, code masqué », sans nombre ; refus : phrase dans la bulle", async () => {
    svc.revealParcelCode.mockResolvedValueOnce({ messageId: "m1", deliveryId: "d1", kind: "EXIT", state: "DONE", code: null });
    const { container } = render(<CodeBubble messageId="m1" />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByText(/parcel.bubble.done/)).toBeTruthy());
    expect(container.querySelector("[data-testid=revealed-code]")).toBeNull();
    cleanup();
    svc.revealParcelCode.mockRejectedValueOnce(err(403, { code: "CODE_NOT_YOURS" }));
    render(<CodeBubble messageId="m2" />);
    fireEvent.click(screen.getByRole("button", { name: /parcel.code.show/ }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("parcel.err.code_not_yours"));
  });
});

describe("ParcelChat : un fil par paire", () => {
  it("liste les personnes, ouvre le fil choisi, affiche les bulles CODE masquées et envoie un message (saisie gardée si échec)", async () => {
    svc.getParcelParties.mockResolvedValue(PARTIES);
    svc.listParcelMessages.mockResolvedValue([
      { id: "m1", kind: "CODE", senderId: "u-recipient", senderName: "Awa", senderRole: "RECIPIENT", content: "[code]", createdAt: "2026-12-24T10:00:00Z", removed: false },
      { id: "m2", kind: "SYSTEM", senderId: "", senderName: "", senderRole: "", content: "Code transmis par la plateforme", createdAt: "2026-12-24T10:00:01Z", removed: false },
    ]);
    render(<ParcelChat parcelId="n1" />);
    await waitFor(() => screen.getByRole("button", { name: /Awa/ }));
    expect(svc.listParcelMessages).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Awa/ }));
    await waitFor(() => expect(svc.listParcelMessages).toHaveBeenCalledWith("d1", "u-recipient"));
    await waitFor(() => expect(screen.getByRole("button", { name: /parcel.code.show/ })).toBeTruthy());
    expect(screen.getByText(/Code transmis par la plateforme/)).toBeTruthy();
    expect(svc.openParcelStream).toHaveBeenCalledWith("d1", "u-recipient", expect.any(Function), expect.any(Function));

    svc.postParcelMessage.mockRejectedValueOnce(err(429)).mockResolvedValueOnce({ id: "m3", kind: "TEXT", senderId: "me", senderName: "", senderRole: "RELAY", content: "Bonjour", createdAt: "2026-12-24T10:05:00Z", removed: false });
    const box = screen.getByPlaceholderText("parcel.chat.write") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => expect(screen.getByText("parcel.chat.err_rate")).toBeTruthy());
    expect((screen.getByPlaceholderText("parcel.chat.write") as HTMLTextAreaElement).value).toBe("Bonjour");
    expect(svc.postParcelMessage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => expect(screen.getByText("Bonjour", { selector: "p" })).toBeTruthy());
    expect((screen.getByPlaceholderText("parcel.chat.write") as HTMLTextAreaElement).value).toBe("");
  });

  it("fil entre deux guichets : mon message (mon identifiant) est à droite, celui de l'autre guichet à gauche, malgré le même rôle RELAY", async () => {
    svc.getParcelParties.mockResolvedValue({ ...PARTIES, others: [{ key: "point-b", role: "RELAY", name: "Relais B" }] });
    svc.listParcelMessages.mockResolvedValue([
      { id: "a", kind: "TEXT", senderId: "me", senderName: "", senderRole: "RELAY", content: "Mon message", createdAt: "2026-12-24T10:00:00Z", removed: false },
      { id: "b", kind: "TEXT", senderId: "staff-b", senderName: "", senderRole: "RELAY", content: "Leur réponse", createdAt: "2026-12-24T10:01:00Z", removed: false },
    ]);
    render(<ParcelChat parcelId="n1" />);
    await waitFor(() => screen.getByText("Mon message"));
    const side = (t: string) => screen.getByText(t).closest("div.flex")!.className;
    expect(side("Mon message")).toContain("justify-end");
    expect(side("Leur réponse")).toContain("justify-start");
  });

  it("messagerie indisponible (colis sans besoin) : état vide explicite ; personne à qui écrire : état vide", async () => {
    svc.getParcelParties.mockRejectedValueOnce(err(409, { code: "PARCEL_WITHOUT_NEED" }));
    render(<ParcelChat parcelId="n1" />);
    await waitFor(() => expect(screen.getByText("parcel.chat.unavailable_title")).toBeTruthy());
    cleanup();
    svc.getParcelParties.mockResolvedValueOnce({ ...PARTIES, others: [] });
    render(<ParcelChat parcelId="n1" />);
    await waitFor(() => expect(screen.getByText("parcel.chat.nobody_title")).toBeTruthy());
  });
});

describe("ParcelChat : un code à 6 chiffres masqué par le Core", () => {
  const open = async () => {
    svc.getParcelParties.mockResolvedValue({ ...PARTIES, others: [PARTIES.others[0]] });
    svc.listParcelMessages.mockResolvedValue([]);
    render(<ParcelChat parcelId="n1" />);
    await waitFor(() => screen.getByPlaceholderText("parcel.chat.write"));
  };
  const sentBack = (extra: object) => ({ id: "m9", kind: "TEXT", senderId: "me", senderName: "", senderRole: "RELAY", content: "Le code est ••••••", createdAt: "2026-12-25T10:00:00Z", removed: false, ...extra });

  it("warning=CONTENT_MASKED : le message est bien parti (affiché masqué), l'auteur est averti et renvoyé vers « Envoyer au livreur »", async () => {
    await open();
    svc.postParcelMessage.mockResolvedValue(sentBack({ warning: "CONTENT_MASKED" }));
    fireEvent.change(screen.getByPlaceholderText("parcel.chat.write"), { target: { value: "Le code est 123456" } });
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => expect(screen.getByText("parcel.chat.masked_title")).toBeTruthy());
    expect(screen.getByText("parcel.chat.masked_text|parcel.codes.send,parcel.desk.tab_codes")).toBeTruthy();
    expect(screen.getByText("Le code est ••••••", { selector: "p" })).toBeTruthy();
    expect((screen.getByPlaceholderText("parcel.chat.write") as HTMLTextAreaElement).value).toBe("");
    expect(document.body.textContent).not.toContain("123456");
    fireEvent.click(screen.getByRole("button", { name: "parcel.chat.masked_dismiss" }));
    expect(screen.queryByText("parcel.chat.masked_title")).toBeNull();
  });

  it("sans warning : aucun avertissement ; l'avertissement d'un envoi disparaît à l'envoi suivant", async () => {
    await open();
    svc.postParcelMessage.mockResolvedValueOnce(sentBack({ warning: "CONTENT_MASKED" })).mockResolvedValueOnce(sentBack({ id: "m10", content: "Bonjour" }));
    const box = () => screen.getByPlaceholderText("parcel.chat.write");
    fireEvent.change(box(), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => screen.getByText("parcel.chat.masked_title"));
    fireEvent.change(box(), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => expect(screen.queryByText("parcel.chat.masked_title")).toBeNull());
    expect(svc.postParcelMessage).toHaveBeenCalledTimes(2);
  });

  it("envoi refusé : pas d'avertissement de masquage, texte gardé, un seul appel", async () => {
    await open();
    svc.postParcelMessage.mockRejectedValue(err(429));
    fireEvent.change(screen.getByPlaceholderText("parcel.chat.write"), { target: { value: "Bonjour" } });
    fireEvent.click(screen.getByRole("button", { name: /parcel.chat.send/ }));
    await waitFor(() => screen.getByText("parcel.chat.err_rate"));
    expect(screen.queryByText("parcel.chat.masked_title")).toBeNull();
    expect((screen.getByPlaceholderText("parcel.chat.write") as HTMLTextAreaElement).value).toBe("Bonjour");
    expect(svc.postParcelMessage).toHaveBeenCalledTimes(1);
  });
});

describe("RecipientCard : ce que le guichet sait du destinataire", () => {
  it("compte rattaché : nom, joignable par la messagerie, bouton « Écrire » vers son fil", async () => {
    svc.getParcelParties.mockResolvedValue(PARTIES);
    const onWrite = vi.fn();
    render(<RecipientCard parcelId="n1" onWrite={onWrite} />);
    await waitFor(() => expect(screen.getByText("parcel.recipient.account")).toBeTruthy());
    expect(screen.getByText("parcel.recipient.account_text|Awa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /parcel.recipient.write/ }));
    expect(onWrite).toHaveBeenCalledWith("u-recipient");
  });

  it("sans compte : dit qu'aucun compte n'est rattaché et que mode et coordonnées ne sont pas communiqués ; pas de bouton", async () => {
    svc.getParcelParties.mockResolvedValue({ ...PARTIES, others: [PARTIES.others[0]] });
    render(<RecipientCard parcelId="n1" onWrite={() => {}} />);
    await waitFor(() => expect(screen.getByText("parcel.recipient.no_account")).toBeTruthy());
    expect(screen.getByText("parcel.recipient.no_account_text")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /parcel.recipient.write/ })).toBeNull();
  });

  it("lecture en échec : erreur avec « Réessayer » (pas de rejeu tout seul) ; colis sans demande de livraison : état dédié", async () => {
    svc.getParcelParties.mockRejectedValueOnce(err(500, { message: "panne" })).mockResolvedValueOnce(PARTIES);
    render(<RecipientCard parcelId="n1" onWrite={() => {}} />);
    await waitFor(() => screen.getByRole("button", { name: /ui.states.error.retry/ }));
    expect(svc.getParcelParties).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /ui.states.error.retry/ }));
    await waitFor(() => expect(screen.getByText("parcel.recipient.account")).toBeTruthy());
    cleanup();
    svc.getParcelParties.mockRejectedValueOnce(err(409, { code: "PARCEL_WITHOUT_NEED" }));
    render(<RecipientCard parcelId="n1" onWrite={() => {}} />);
    await waitFor(() => expect(screen.getByText("parcel.recipient.unavailable_title")).toBeTruthy());
  });
});

describe("UnretrievedParcels : colis gardés, rappels automatiques, messages", () => {
  const HELD = [{ trackingNumber: "abcdef12-0000-4000-8000-000000000000", relayPointId: "p-1", status: "AT_HUB", depositedAt: new Date(Date.now() - 5 * 86_400_000).toISOString(), maskedRecipientName: "", maskedRecipientPhone: "" }];

  it("annonce les rappels envoyés par la plateforme ; « Messages » ouvre le guichet du colis sur la messagerie ; vide : état dédié", () => {
    const onDesk = vi.fn();
    render(<UnretrievedParcels parcels={HELD as never} pricing={{ gracePeriodDays: 3, penaltyPerDay: 100, currency: "XAF" } as never} onPickup={() => {}} onDesk={onDesk} />);
    expect(screen.getByTestId("hold-reminders").textContent).toContain("unretrieved.reminders_text");
    fireEvent.click(screen.getByRole("button", { name: /parcel.desk.messages/ }));
    expect(onDesk).toHaveBeenCalledWith(HELD[0], "messages");
    cleanup();
    render(<UnretrievedParcels parcels={[]} pricing={null} onPickup={() => {}} />);
    expect(screen.getByText("unretrieved.empty.title")).toBeTruthy();
  });
});

describe("HandoverDialog : remise avec le code du destinataire", () => {
  const open = (extra: Partial<React.ComponentProps<typeof HandoverDialog>> = {}) =>
    render(<HandoverDialog mode="pickup" trackingNumber="parcel-9" relayPointId="p-1" onClose={() => {}} onDone={() => {}} {...extra} />);
  beforeEach(() => forgetBlock("p-1:parcel-9"));

  it("n'envoie que 6 chiffres (un autre code ferait compter un essai faux pour rien)", async () => {
    open();
    const otp = screen.getByLabelText(/manager.handover.otp/) as HTMLInputElement;
    fireEvent.change(otp, { target: { value: "12a34" } });
    expect(otp.value).toBe("1234");
    expect((screen.getByRole("button", { name: /manager.handover.pickup_cta/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(otp, { target: { value: "123456789" } });
    expect(otp.value).toBe("123456");
    expect((screen.getByRole("button", { name: /manager.handover.pickup_cta/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("400 code incorrect : lisible sous le champ, saisie gardée, une seule requête, focus sur le champ", async () => {
    manager.pickup.mockRejectedValue(err(400, { code: "INVALID_HANDOVER_CODE" }));
    open();
    const otp = screen.getByLabelText(/manager.handover.otp/) as HTMLInputElement;
    fireEvent.change(otp, { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByText("parcel.handover.err_invalid")).toBeTruthy());
    expect(otp.value).toBe("111111");
    expect(manager.pickup).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(otp);
  });

  it("409 pas la destination, 403 identité : phrases dédiées dans la fenêtre", async () => {
    manager.pickup.mockRejectedValueOnce(err(409, { code: "NOT_DESTINATION_RELAY" })).mockRejectedValueOnce(err(403, { code: "IDENTITY_REQUIRED", scope: "RELAY_OPS" }));
    open();
    fireEvent.change(screen.getByLabelText(/manager.handover.otp/), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByText("parcel.handover.err_not_destination")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByText("parcel.handover.err_identity")).toBeTruthy());
    expect(manager.pickup).toHaveBeenCalledTimes(2);
  });

  it("409 relais fermé : le motif et la réouverture sont dits, le personnel passe outre avec un motif de 3 caractères au moins, une seule requête de plus", async () => {
    manager.pickup.mockRejectedValueOnce(err(409, { code: "RELAY_CLOSED", closedBecause: "HOLIDAY", nextOpening: "2027-01-04T07:00:00Z" })).mockResolvedValueOnce({});
    open();
    fireEvent.change(screen.getByLabelText(/manager.handover.otp/), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByTestId("override-reason")).toBeTruthy());
    expect(manager.pickup).toHaveBeenCalledTimes(1);
    expect(manager.pickup.mock.calls[0][0]).not.toHaveProperty("overrideReason");

    const button = () => screen.getByRole("button", { name: /parcel.handover.override_action/ }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    fireEvent.change(screen.getByTestId("override-reason"), { target: { value: "ab" } });
    expect(button().disabled).toBe(true);
    fireEvent.change(screen.getByTestId("override-reason"), { target: { value: "Client présent, relais ouvert pour lui" } });
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    await waitFor(() => expect(manager.pickup).toHaveBeenCalledTimes(2));
    expect(manager.pickup.mock.calls[1][0]).toMatchObject({ recipientOtp: "111111", overrideReason: "Client présent, relais ouvert pour lui" });
  });

  it("409 relais plein au dépôt : la capacité et les relais voisins sont proposés", async () => {
    manager.deposit.mockRejectedValue(err(409, { code: "RELAY_FULL", capacity: 20, nearby: [{ relayId: "r2", name: "Kiosque Bastos", distanceKm: 1.25, availableSlots: 4 }] }));
    render(<HandoverDialog mode="deposit" trackingNumber="parcel-9" relayPointId="p-1" onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.deposit_cta/ }));
    await waitFor(() => expect(screen.getByTestId("nearby-relays")).toBeTruthy());
    expect(screen.getByTestId("nearby-relays").textContent).toContain("Kiosque Bastos");
  });

  it("429 bloqué : compte à rebours, champ et bouton fermés, saisie conservée, blocage gardé à la réouverture ; levé à zéro sans rien renvoyer", async () => {
    manager.pickup.mockRejectedValue(err(429, { code: "HANDOVER_CODE_BLOCKED", retryAfterSeconds: 3 }));
    const { unmount } = open();
    const otp = () => screen.getByLabelText(/manager.handover.otp/) as HTMLInputElement;
    fireEvent.change(otp(), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByTestId("block-countdown").textContent).toBe("parcel.handover.retry_in|0:03"));
    expect(otp().disabled).toBe(true);
    expect(otp().value).toBe("111111");
    expect((screen.getByRole("button", { name: /manager.handover.pickup_cta/ }) as HTMLButtonElement).disabled).toBe(true);
    // fermer puis rouvrir la fenêtre ne lève pas le blocage
    unmount();
    open();
    fireEvent.change(otp(), { target: { value: "222222" } });
    expect(screen.getByTestId("block-countdown")).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("block-countdown")).toBeNull(), { timeout: 5000 });
    expect(otp().disabled).toBe(false);
    expect(manager.pickup).toHaveBeenCalledTimes(1);
  });

  it("le blocage annoncé APRÈS plus d'une seconde d'ouverture démarre bien le décompte, qui descend ensuite à la seconde", async () => {
    manager.pickup.mockRejectedValue(err(429, { code: "HANDOVER_CODE_BLOCKED", retryAfterSeconds: 6 }));
    open();
    await act(async () => { await new Promise((r) => setTimeout(r, 1300)); });
    fireEvent.change(screen.getByLabelText(/manager.handover.otp/), { target: { value: "333333" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByTestId("block-countdown").textContent).toBe("parcel.handover.retry_in|0:06"));
    await waitFor(() => expect(screen.getByTestId("block-countdown").textContent).toMatch(/0:0[3-5]$/), { timeout: 4000 });
  });

  it("réseau coupé : rien n'est perdu, message dédié", async () => {
    manager.pickup.mockRejectedValue({ code: "ERR_NETWORK" });
    open();
    fireEvent.change(screen.getByLabelText(/manager.handover.otp/), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.pickup_cta/ }));
    await waitFor(() => expect(screen.getByText("parcel.handover.err_offline")).toBeTruthy());
    expect((screen.getByLabelText(/manager.handover.otp/) as HTMLInputElement).value).toBe("111111");
  });

  it("le destinataire peut transférer son code : « Ouvrir la messagerie » mène au fil du colis", () => {
    const onMessages = vi.fn();
    open({ onMessages });
    fireEvent.click(screen.getByRole("button", { name: /parcel.handover.open_messages/ }));
    expect(onMessages).toHaveBeenCalledWith("parcel-9");
  });
});
