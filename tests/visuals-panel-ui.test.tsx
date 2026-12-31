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
const service = vi.hoisted(() => ({ uploadVisual: vi.fn(), removeVisual: vi.fn() }));
vi.mock("@/services/managerService", () => service);

import { VisualsPanel } from "@/components/console/VisualsPanel";

afterEach(cleanup);
beforeEach(() => { service.uploadVisual.mockReset(); service.removeVisual.mockReset(); });

const img = (n: string) => `uploads/images/${n}.jpg`;
const six = { storefrontPhotoUrl: img("devanture_1"), shopPhotoUrl: img("interieur_1"), photoUrls: [img("devanture_1"), img("interieur_1"), img("point_a"), img("point_b"), img("point_c"), img("point_d")] };

describe("D-403 — images du point relais (VisualsPanel)", () => {
  it("six images : toutes affichées par le relais de l'application, compteur 6 sur 6, ajout fermé avec son explication", () => {
    const { container } = render(<VisualsPanel pointId="p" initial={six} />);
    const srcs = [...container.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["/api/files/images/devanture_1.jpg", "/api/files/images/interieur_1.jpg", ...["a", "b", "c", "d"].map((x) => `/api/files/images/point_${x}.jpg`)]);
    expect(screen.getByText("manager.visuals.count|6,6")).toBeTruthy();
    expect((screen.getByText("manager.visuals.add_gallery").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("manager.visuals.full")).toBeTruthy();
  });

  it("moins de six : l'ajout est ouvert et dépose dans la galerie", async () => {
    service.uploadVisual.mockResolvedValue({ ...six, photoUrls: [...six.photoUrls, img("point_e")].slice(0, 6) });
    const { container } = render(<VisualsPanel pointId="p" initial={{ photoUrls: [img("point_a")] }} />);
    expect(screen.getByText("manager.visuals.count|1,6")).toBeTruthy();
    const add = screen.getByText("manager.visuals.add_gallery").closest("button") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    const input = container.querySelectorAll('input[type="file"]')[2] as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    await waitFor(() => expect(service.uploadVisual).toHaveBeenCalledWith("p", "gallery", expect.any(File)));
  });

  it("le retrait demande une confirmation, puis retire l'image par son nom de fichier", async () => {
    service.removeVisual.mockResolvedValue({ photoUrls: [img("point_a")] });
    render(<VisualsPanel pointId="p" initial={{ photoUrls: [img("point_a"), img("point_b")] }} />);
    const [first] = screen.getAllByLabelText("manager.visuals.remove_label");
    fireEvent.click(first);
    expect(service.removeVisual).not.toHaveBeenCalled();           // un seul clic ne retire rien
    fireEvent.click(screen.getByText("common.cancel"));
    expect(screen.getAllByLabelText("manager.visuals.remove_label")).toHaveLength(2);
    fireEvent.click(screen.getAllByLabelText("manager.visuals.remove_label")[1]);
    // the other image keeps its plain « remove » button: the confirming one has no aria-label
    const confirm = screen.getAllByText("manager.visuals.remove", { selector: "button" }).find((b) => !b.getAttribute("aria-label"))!;
    fireEvent.click(confirm);
    await waitFor(() => expect(service.removeVisual).toHaveBeenCalledWith("p", "point_b.jpg"));
  });

  it("un échec du retrait s'affiche dans le bloc et garde les images", async () => {
    service.removeVisual.mockRejectedValue(new Error("boom"));
    render(<VisualsPanel pointId="p" initial={{ photoUrls: [img("point_a")] }} />);
    fireEvent.click(screen.getByLabelText("manager.visuals.remove_label"));
    fireEvent.click(screen.getByText("manager.visuals.remove", { selector: "button" }));
    await waitFor(() => expect(screen.getByRole("alert", {}).textContent).toBeTruthy());
    expect(screen.getByText("manager.visuals.count|1,6")).toBeTruthy();
  });
});
