// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
const svc = vi.hoisted(() => ({ deposit: vi.fn(), pickup: vi.fn(), saveCapacity: vi.fn(), savePricing: vi.fn(), addClosure: vi.fn(), removeClosure: vi.fn(), saveSchedule: vi.fn(), DAYS: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] }));
vi.mock("@/services/managerService", () => svc);

import { CapacityDialog } from "@/components/console/CapacityDialog";
import { ClosureNotice } from "@/components/console/ClosureNotice";
import { HandoverDialog } from "@/components/console/HandoverDialog";
import { HoursEditor } from "@/components/console/HoursEditor";
import { PricingForm } from "@/components/console/PricingForm";

beforeEach(() => { Object.values(svc).forEach((m) => typeof m === "function" && (m as ReturnType<typeof vi.fn>).mockReset?.()); toast.mockReset(); });
afterEach(cleanup);

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe("capacité d'accueil", () => {
  const open = (held = 0) => render(<CapacityDialog pointId="p1" open capacity={10} held={held} onClose={() => {}} onSaved={() => {}} />);
  it("enregistre la capacité saisie (300) et prévient", async () => {
    svc.saveCapacity.mockResolvedValue({ capacity: 300, currentLoad: 0, freePlaces: 300 });
    const onSaved = vi.fn();
    render(<CapacityDialog pointId="p1" open capacity={10} held={0} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText(/manager.capacity.label/), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(svc.saveCapacity).toHaveBeenCalledWith("p1", 300));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
  it("refuse 0, une décimale, et une capacité sous les colis gardés (avec la raison à l'écran)", () => {
    open(8);
    const input = screen.getByLabelText(/manager.capacity.label/);
    const save = () => screen.getByRole("button", { name: "common.save" }) as HTMLButtonElement;
    fireEvent.change(input, { target: { value: "0" } });
    expect(save().disabled).toBe(true);
    expect(screen.getByText("manager.capacity.invalid")).toBeTruthy();
    fireEvent.change(input, { target: { value: "2.5" } });
    expect(save().disabled).toBe(true);
    fireEvent.change(input, { target: { value: "5" } });
    expect(save().disabled).toBe(true);
    expect(screen.getByText(/manager.capacity.below_held/)).toBeTruthy();
    fireEvent.change(input, { target: { value: "8" } });
    expect(save().disabled).toBe(false);
  });
  it("une erreur du Core reste dans la fenêtre, la saisie est gardée", async () => {
    svc.saveCapacity.mockRejectedValue({ response: { status: 500, data: { error: "Indisponible" } } });
    open();
    fireEvent.change(screen.getByLabelText(/manager.capacity.label/), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(screen.getByText("manager.capacity.failed", { selector: "*" })).toBeTruthy());
    expect((screen.getByLabelText(/manager.capacity.label/) as HTMLInputElement).value).toBe("50");
  });
});

describe("fermetures exceptionnelles", () => {
  const base = { timezone: "Africa/Douala", declared: true, openNow: true, nextOpening: null, hours: [], closures: [] as { id: string; startsOn: string; endsOn: string; label?: string }[] };
  it("rappelle sur la fiche la fermeture en cours ou proche, pas une lointaine ou passée", () => {
    const { rerender, container } = render(<ClosureNotice schedule={{ ...base, closures: [{ id: "a", startsOn: day(-1), endsOn: day(1), label: "Travaux" }] } as never} onOpen={() => {}} />);
    expect(screen.getByText("manager.closures.notice.ongoing")).toBeTruthy();
    rerender(<ClosureNotice schedule={{ ...base, closures: [{ id: "a", startsOn: day(5), endsOn: day(6) }] } as never} onOpen={() => {}} />);
    expect(screen.getByText("manager.closures.notice.upcoming")).toBeTruthy();
    rerender(<ClosureNotice schedule={{ ...base, closures: [{ id: "a", startsOn: day(90), endsOn: day(91) }] } as never} onOpen={() => {}} />);
    expect(container.textContent).toBe("");
    rerender(<ClosureNotice schedule={{ ...base, closures: [{ id: "a", startsOn: day(-9), endsOn: day(-8) }] } as never} onOpen={() => {}} />);
    expect(container.textContent).toBe("");
  });
  it("retirer demande confirmation ; « Garder » n'appelle rien", async () => {
    svc.removeClosure.mockResolvedValue(undefined);
    render(<HoursEditor pointId="p1" initial={{ ...base, closures: [{ id: "c1", startsOn: day(10), endsOn: day(10), label: "[TEST]" }] } as never} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.remove" }));
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.keep" }));
    expect(svc.removeClosure).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.remove" }));
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.confirm_yes" }));
    await waitFor(() => expect(svc.removeClosure).toHaveBeenCalledWith("p1", "c1"));
  });
  it("modifier = ajouter la nouvelle période puis retirer l'ancienne, dans cet ordre", async () => {
    const order: string[] = [];
    svc.addClosure.mockImplementation(async () => { order.push("add"); });
    svc.removeClosure.mockImplementation(async () => { order.push("remove"); });
    render(<HoursEditor pointId="p1" initial={{ ...base, closures: [{ id: "c1", startsOn: day(10), endsOn: day(12), label: "[TEST]" }] } as never} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.edit" }));
    const dates = document.querySelectorAll("input[type=date]");
    fireEvent.change(dates[1], { target: { value: day(11) } });
    fireEvent.click(screen.getByRole("button", { name: "manager.closures.save_edit" }));
    await waitFor(() => expect(order).toEqual(["add", "remove"]));
    expect(svc.addClosure).toHaveBeenCalledWith("p1", { startsOn: day(10), endsOn: day(11), label: "[TEST]" });
    expect(svc.removeClosure).toHaveBeenCalledWith("p1", "c1");
  });
  it("fin avant le début : la raison est écrite et « Ajouter » reste fermé", () => {
    render(<HoursEditor pointId="p1" initial={base as never} onChanged={() => {}} />);
    const dates = document.querySelectorAll("input[type=date]");
    fireEvent.change(dates[0], { target: { value: day(10) } });
    fireEvent.change(dates[1], { target: { value: day(5) } });
    expect(screen.getByText("manager.closures.problem.order")).toBeTruthy();
    expect((screen.getByRole("button", { name: "manager.closures.add" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("frais et dépôt : dire pourquoi ça ne part pas", () => {
  it("frais : un montant vide ou négatif explique pourquoi « Enregistrer » est fermé", () => {
    render(<PricingForm pointId="p1" initial={{ baseFee: 100, pricePerDay: 10, gracePeriodDays: 1, penaltyPerDay: 5, pricePerKg: 0, pricePerCbm: 0, fragileSurcharge: 0, perishableSurcharge: 0, currency: "XAF" } as never} />);
    expect(screen.queryByText("manager.pricing.invalid")).toBeNull();
    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "-5" } });
    expect(screen.getByText("manager.pricing.invalid")).toBeTruthy();
    expect((screen.getByRole("button", { name: "common.save" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("dépôt saisi à la main : un identifiant qui n'est pas un UUID n'est pas envoyé au Core", () => {
    render(<HandoverDialog mode="deposit" relayPointId="p-1" onClose={() => {}} onDone={() => {}} />);
    fireEvent.change(screen.getByLabelText(/manager.handover.tracking/), { target: { value: "not-a-valid-id" } });
    fireEvent.click(screen.getByRole("button", { name: /manager.handover.deposit_cta/ }));
    expect(screen.getByText("manager.handover.tracking_invalid")).toBeTruthy();
    expect(svc.deposit).not.toHaveBeenCalled();
  });
});

describe("envois du point : retirer un envoi publié", () => {
  it("le bouton « Retirer » n'existe que pour un envoi publié sans livreur, et demande confirmation", async () => {
    vi.resetModules();
    vi.doMock("@/services/shipmentService", () => ({
      listShipments: vi.fn().mockResolvedValue([
        { id: "a", title: "Publié", status: "PUBLISHED", pricingMode: "QUOTE_REQUEST" },
        { id: "b", title: "Négociation", status: "IN_NEGOTIATION", pricingMode: "QUOTE_REQUEST" },
        { id: "c", title: "Annulé", status: "CANCELLED", pricingMode: "QUOTE_REQUEST", trackingCode: "TNT-1" },
        { id: "d", title: "Choisi", status: "PUBLISHED", pricingMode: "QUOTE_REQUEST", assignedFreelancerId: "f1" },
      ]),
      withdrawShipment: vi.fn().mockResolvedValue(undefined),
    }));
    vi.doMock("@/services/fleetService", () => ({ fleetDrivers: vi.fn().mockResolvedValue([]) }));
    vi.doMock("@/components/console/shipments/NewShipmentDialog", () => ({ NewShipmentDialog: () => null }));
    vi.doMock("@/components/console/shipments/ResponsesDialog", () => ({ ResponsesDialog: () => null }));
    vi.doMock("@/components/ui/track-link", () => ({ TrackLink: () => <span>track</span> }));
    const { ShipmentsPanel } = await import("@/components/console/ShipmentsPanel");
    const { withdrawShipment } = await import("@/services/shipmentService");
    render(<ShipmentsPanel point={{ id: "p1" } as never} enabled epoch={0} onChanged={() => {}} />);
    await screen.findByText("Publié");
    expect(screen.getAllByRole("button", { name: "shipment.withdraw.action" })).toHaveLength(1); // a seul : b négociation, c annulé, d a un livreur
    expect(screen.getAllByRole("button", { name: "shipment.action.responses" })).toHaveLength(3); // a, b et d (publié), pas l'annulé
    fireEvent.click(screen.getByRole("button", { name: "shipment.withdraw.action" }));
    fireEvent.click(screen.getByRole("button", { name: "shipment.withdraw.keep" }));
    expect(withdrawShipment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "shipment.withdraw.action" }));
    fireEvent.click(screen.getByRole("button", { name: "shipment.withdraw.yes" }));
    await waitFor(() => expect(withdrawShipment).toHaveBeenCalledWith("p1", "a"));
  });
});
