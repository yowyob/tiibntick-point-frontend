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
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { firstName: "Moi", lastName: "Même", phone: "+237677000000", email: "moi@example.org" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: (t: unknown) => toasts.push(t) }) }));
vi.mock("@/components/PlaceSearch", () => ({ PlaceSearch: () => null }));
vi.mock("@/lib/shipments/payload", async (orig) => ({ ...(await orig<typeof import("@/lib/shipments/payload")>()), validate: () => ({}) }));
const toasts: unknown[] = [];
const createShipment = vi.fn();
const listDispatchDrivers = vi.fn();
vi.mock("@/services/shipmentService", () => ({
  createShipment: (...a: unknown[]) => createShipment(...a),
  listDispatchDrivers: (...a: unknown[]) => listDispatchDrivers(...a),
  nearbyRelayPoints: async () => [],
}));

import { NewShipmentDialog } from "@/components/console/shipments/NewShipmentDialog";

const point = { id: "p-1", name: "Relais", address: "Rue 1", city: "Douala", latitude: 4, longitude: 9 } as never;
const DRIVERS = [
  { id: "d-free", firstName: "Awa", lastName: "Ndiaye", rating: 4.5, availability: "AVAILABLE" },
  { id: "d-busy", firstName: "Paul", lastName: "Eto", rating: null, availability: "BUSY" },
  { id: "d-pause", firstName: "Lea", lastName: "Mbia", rating: null, availability: "PAUSED" },
];

beforeEach(() => { createShipment.mockReset().mockResolvedValue({ id: "n-1" }); listDispatchDrivers.mockReset().mockResolvedValue(DRIVERS); toasts.length = 0; });
afterEach(cleanup);

const open = () => render(<NewShipmentDialog open point={point} onClose={() => {}} onDone={() => {}} />);

describe("envoi au guichet : confier l'envoi d'emblée à un livreur du point (D-423)", () => {
  it("sur devis, aucun choix de livreur ; en prix fixe, les livreurs et leur disponibilité, seuls les disponibles se choisissent", async () => {
    open();
    expect(screen.queryByText("shipment.section.driver")).toBeNull();
    fireEvent.click(screen.getByText("shipment.mode.go"));
    await screen.findByText("shipment.section.driver");
    const free = screen.getByRole("option", { name: /Awa Ndiaye/ }) as HTMLOptionElement;
    expect(free.disabled).toBe(false);
    expect(free.textContent).toContain("shipment.driver.AVAILABLE");
    expect((screen.getByRole("option", { name: /Paul Eto/ }) as HTMLOptionElement).disabled).toBe(true);
    expect((screen.getByRole("option", { name: /Lea Mbia/ }) as HTMLOptionElement).disabled).toBe(true);
    expect(screen.getByText("shipment.new.cta_go")).toBeTruthy();
  });

  it("un livreur choisi : le bouton devient « créer et affecter » et la création reçoit son identifiant", async () => {
    open();
    fireEvent.click(screen.getByText("shipment.mode.go"));
    await screen.findByText("shipment.section.driver");
    fireEvent.change(screen.getByRole("combobox", { name: /shipment.driver.label/ }), { target: { value: "d-free" } });
    expect(screen.getByText("shipment.driver.immediate")).toBeTruthy();
    fireEvent.click(screen.getByText("shipment.new.cta_dispatch"));
    await waitFor(() => expect(createShipment).toHaveBeenCalledTimes(1));
    expect(createShipment.mock.calls[0][0]).toBe("p-1");
    expect(createShipment.mock.calls[0][1]).toBe("GO");
    expect(createShipment.mock.calls[0][3]).toBe("d-free");
    await waitFor(() => expect(toasts.length).toBe(1));
    expect((toasts[0] as { title: string }).title).toBe("shipment.new.dispatched");
  });

  it("sans livreur choisi, l'envoi est publié comme avant (aucun identifiant transmis)", async () => {
    open();
    fireEvent.click(screen.getByText("shipment.mode.go"));
    await screen.findByText("shipment.section.driver");
    fireEvent.click(screen.getByText("shipment.new.cta_go"));
    await waitFor(() => expect(createShipment).toHaveBeenCalledTimes(1));
    expect(createShipment.mock.calls[0][3]).toBeUndefined();
  });

  it("un rôle sans droit d'affecter (le Core refuse la liste) ne voit pas la section, et peut publier", async () => {
    listDispatchDrivers.mockRejectedValue(new Error("403"));
    open();
    fireEvent.click(screen.getByText("shipment.mode.go"));
    await waitFor(() => expect(listDispatchDrivers).toHaveBeenCalled());
    expect(screen.queryByText("shipment.section.driver")).toBeNull();
    expect(screen.getByText("shipment.new.cta_go")).toBeTruthy();
  });
});
