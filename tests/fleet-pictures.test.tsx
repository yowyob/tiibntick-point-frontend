// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}|${Object.values(params).join(",")}` : key),
  useI18n: () => ({ language: "fr" }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const service = vi.hoisted(() => ({ addVehiclePhoto: vi.fn(), removeVehiclePhoto: vi.fn() }));
vi.mock("@/services/fleetService", () => service);

import { VehiclePhotosDialog } from "@/components/console/fleet/VehiclePhotosDialog";
import type { Vehicle } from "@/types/fleet";

afterEach(cleanup);
beforeEach(() => { service.addVehiclePhoto.mockReset(); service.removeVehiclePhoto.mockReset(); });

const img = (n: string) => `uploads/images/${n}.jpg`;
const vehicle = (urls: string[]): Vehicle => ({ id: "v1", registrationNumber: "LT-123-AB", brand: "Yamaha", model: "Crypton", yearOfManufacture: 2022, type: "MOTORCYCLE", status: "AVAILABLE", photoUrls: urls });

describe("D-406 — images d'un véhicule de la flotte (VehiclePhotosDialog)", () => {
  it("six images : toutes affichées par le relais de l'application, compteur 6 sur 6, ajout fermé", () => {
    render(<VehiclePhotosDialog vehicle={vehicle(["a", "b", "c", "d", "e", "f"].map((x) => img(`vehicule_${x}`)))} pointId="p" onClose={() => {}} onDone={() => {}} />);
    const srcs = [...document.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["a", "b", "c", "d", "e", "f"].map((x) => `/api/files/images/vehicule_${x}.jpg`));
    expect(screen.getByText("manager.visuals.count|6,6")).toBeTruthy();
    expect((screen.getByText("manager.visuals.add_gallery").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("fleet.photos.full")).toBeTruthy();
  });

  it("sans image : message vide ; l'ajout dépose le fichier et affiche la liste rendue par le Core", async () => {
    service.addVehiclePhoto.mockResolvedValue(vehicle([img("vehicule_a")]));
    const onDone = vi.fn();
    render(<VehiclePhotosDialog vehicle={vehicle([])} pointId="p" onClose={() => {}} onDone={onDone} />);
    expect(screen.getByText("fleet.photos.none")).toBeTruthy();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    await waitFor(() => expect(service.addVehiclePhoto).toHaveBeenCalledWith("p", "v1", expect.any(File)));
    await waitFor(() => expect(screen.getByText("manager.visuals.count|1,6")).toBeTruthy());
    expect(onDone).toHaveBeenCalled();
  });

  it("un fichier qui n'est pas une image n'est pas envoyé", () => {
    render(<VehiclePhotosDialog vehicle={vehicle([])} pointId="p" onClose={() => {}} onDone={() => {}} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    expect(service.addVehiclePhoto).not.toHaveBeenCalled();
    expect(screen.getByText("manager.visuals.not_image")).toBeTruthy();
  });

  it("le retrait demande une confirmation, puis retire l'image par son nom de fichier ; un échec reste dans la fenêtre", async () => {
    service.removeVehiclePhoto.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(vehicle([img("vehicule_b")]));
    render(<VehiclePhotosDialog vehicle={vehicle([img("vehicule_a"), img("vehicule_b")])} pointId="p" onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(screen.getAllByLabelText("manager.visuals.remove_label")[0]);
    expect(service.removeVehiclePhoto).not.toHaveBeenCalled();
    const confirm = () => screen.getAllByText("manager.visuals.remove", { selector: "button" }).find((b) => !b.getAttribute("aria-label"))!;
    fireEvent.click(confirm());
    await waitFor(() => expect(service.removeVehiclePhoto).toHaveBeenCalledWith("p", "v1", "vehicule_a.jpg"));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("manager.visuals.count|2,6")).toBeTruthy(); // l'échec garde les deux images
    fireEvent.click(screen.getAllByLabelText("manager.visuals.remove_label")[0]);
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getByText("manager.visuals.count|1,6")).toBeTruthy());
  });
});
