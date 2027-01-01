// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}|${Object.values(params).join(",")}` : key),
  useI18n: () => ({ language: "fr" }),
}));

import { ExpectedParcels } from "@/components/console/ExpectedParcels";
import { ParcelTable, type StorageView } from "@/components/console/ParcelTable";
import { StorageCell } from "@/components/console/StorageCell";
import { normalizeStorageEntry, type StorageEntry } from "@/lib/storage";

afterEach(cleanup);

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 3_600_000).toISOString();
const running = (days: number, extra: Partial<StorageEntry> = {}): StorageEntry => ({ packetId: A, relayPointId: "rp", depositId: "d", deliveryStatus: "AT_RELAY_HUB", storageEndsAt: inDays(days), storageDays: 7, storageState: "RUNNING", reminders: [], trackingCode: null, ...extra });
const parcel = (id: string, status: "AT_HUB" | "PICKED_UP_FROM_HUB" = "AT_HUB") => ({ trackingNumber: id, relayPointId: "rp", status, depositedAt: "2026-12-20T10:00:00Z", maskedRecipientName: "", maskedRecipientPhone: "" });
const view = (over: Partial<StorageView> = {}): StorageView => ({ entries: [], loading: false, error: undefined, reload: () => {}, ...over });

describe("StorageCell : vraie date de fin de garde et rappels", () => {
  it("garde en cours : la date du Core, les jours restants et les jours accordés", () => {
    render(<StorageCell entry={running(3)} loading={false} failed={false} />);
    const cell = screen.getByTestId("storage-cell");
    expect(cell.getAttribute("data-state")).toBe("RUNNING");
    expect(cell.querySelector("time")!.getAttribute("datetime")).toBeTruthy();
    expect(within(cell).getByText("manager.storage.days_left|3")).toBeTruthy();
    expect(within(cell).getByText("manager.storage.granted|7")).toBeTruthy();
  });

  it("dernier jour et garde échue sont distingués", () => {
    render(<StorageCell entry={running(0)} loading={false} failed={false} />);
    expect(screen.getByText("manager.storage.last_day")).toBeTruthy();
    cleanup();
    render(<StorageCell entry={running(-2, { storageState: "EXPIRED" })} loading={false} failed={false} />);
    expect(screen.getByText("manager.storage.state_expired")).toBeTruthy();
  });

  it("rappels : envoyé (avec ou sans heure), prévu, pas encore planifié", () => {
    const entry = running(5, { reminders: [
      { kind: "EARLY_1", scheduledAt: inDays(-3), sent: true, sentAt: null },
      { kind: "EARLY_2", scheduledAt: inDays(1), sent: false, sentAt: null },
      { kind: "STORAGE_EXPIRING", scheduledAt: null, sent: false, sentAt: null },
    ] });
    render(<StorageCell entry={entry} loading={false} failed={false} />);
    expect(screen.getByTestId("reminder-EARLY_1").textContent).toContain("manager.storage.reminder_early_1");
    expect(screen.getByTestId("reminder-EARLY_1").textContent).toContain("manager.storage.sent");
    expect(screen.getByTestId("reminder-EARLY_1").getAttribute("data-sent")).toBe("true");
    expect(screen.getByTestId("reminder-EARLY_2").textContent).toContain("manager.storage.planned|");
    expect(screen.getByTestId("reminder-STORAGE_EXPIRING").textContent).toContain("manager.storage.not_planned");
  });

  it("NONE : affiché sans date et sans erreur", () => {
    const none = normalizeStorageEntry({ deposit: { packetId: A }, storageState: "NONE" })!;
    const { container } = render(<StorageCell entry={none} loading={false} failed={false} />);
    expect(screen.getByTestId("storage-none").textContent).toBe("manager.storage.state_none");
    expect(container.querySelector("time")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("chargement : repère de chargement ; élément absent ou lecture en échec : tiret, jamais d'invention", () => {
    const { container } = render(<StorageCell entry={undefined} loading failed={false} />);
    expect(container.querySelector(".skeleton")).toBeTruthy();
    cleanup();
    render(<StorageCell entry={undefined} loading={false} failed={false} />);
    expect(screen.getByTestId("storage-unknown")).toBeTruthy();
    cleanup();
    render(<StorageCell entry={undefined} loading failed />);
    expect(screen.getByTestId("storage-unknown")).toBeTruthy();
  });
});

describe("ParcelTable : colonne de fin de garde", () => {
  it("la garde de chaque colis déposé est jointe par son identifiant ; un colis retiré n'a pas de garde", () => {
    render(<ParcelTable parcels={[parcel(A), parcel(B, "PICKED_UP_FROM_HUB")]} onPickup={() => {}} onDeposit={() => {}} storage={view({ entries: [running(2)] })} />);
    expect(screen.getByText("manager.stock.col.storage")).toBeTruthy();
    expect(screen.getAllByTestId("storage-cell")).toHaveLength(1);
    expect(screen.getByText("manager.storage.days_left|2")).toBeTruthy();
  });

  it("« Suivre sur la carte » : présent quand le Core donne le code de suivi public, jamais construit avec l'identifiant du colis", () => {
    render(<ParcelTable parcels={[parcel(A), parcel(B)]} onPickup={() => {}} onDeposit={() => {}} storage={view({ entries: [running(2, { trackingCode: "TNT-20270101-ABCDEFGH" }), running(2, { packetId: B, trackingCode: null })] })} />);
    const links = screen.getAllByText("track.on_map");
    expect(links).toHaveLength(1);
    const href = links[0].closest("a")!.getAttribute("href")!;
    expect(href).toContain("TNT-20270101-ABCDEFGH");
    expect(href).not.toContain(A);
  });

  it("le code de suivi de la réponse du Core est repris par la lecture de la garde ; absent : null", () => {
    const raw = { deposit: { packetId: A }, storageState: "NONE" };
    expect(normalizeStorageEntry({ ...raw, trackingCode: "TNT-1" })!.trackingCode).toBe("TNT-1");
    expect(normalizeStorageEntry(raw)!.trackingCode).toBeNull();
  });

  it("sans vue de garde : pas de colonne (affichage d'avant inchangé)", () => {
    render(<ParcelTable parcels={[parcel(A)]} onPickup={() => {}} onDeposit={() => {}} />);
    expect(screen.queryByText("manager.stock.col.storage")).toBeNull();
  });

  it("lecture de la garde en échec : avis avec « Réessayer » qui relance la lecture, la liste reste affichée", () => {
    const reload = vi.fn();
    render(<ParcelTable parcels={[parcel(A)]} onPickup={() => {}} onDeposit={() => {}} storage={view({ entries: undefined, error: { response: { status: 502 } }, reload })} />);
    expect(screen.getByText("manager.storage.failed")).toBeTruthy();
    expect(screen.getByTestId("storage-unknown")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /ui.states.error.retry/ }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText(A.slice(0, 8) + "…")).toBeTruthy();
  });

  it("chargement de la garde : repère de chargement dans la colonne", () => {
    const { container } = render(<ParcelTable parcels={[parcel(A)]} onPickup={() => {}} onDeposit={() => {}} storage={view({ entries: undefined, loading: true })} />);
    expect(container.querySelector(".skeleton")).toBeTruthy();
  });

  it("stock vide : état vide existant", () => {
    render(<ParcelTable parcels={[]} onPickup={() => {}} onDeposit={() => {}} storage={view()} />);
    expect(screen.getByText("manager.stock.empty.title")).toBeTruthy();
  });
});

describe("UnretrievedParcels et HandoverDialog : « Suivre sur la carte »", () => {
  it("la liste des non retirés propose le lien pour les colis dont le code public est connu, et pour eux seuls", async () => {
    const { UnretrievedParcels } = await import("@/components/console/UnretrievedParcels");
    render(<UnretrievedParcels parcels={[{ ...parcel(A), trackingCode: "TNT-1" }, parcel(B)]} pricing={null} onPickup={() => {}} />);
    const links = screen.getAllByText("track.on_map");
    expect(links).toHaveLength(1);
    expect(links[0].closest("a")!.getAttribute("href")).toContain("TNT-1");
  });

  it("la fenêtre de remise d'un colis connu montre le lien ; sans code, rien", async () => {
    const { HandoverDialog } = await import("@/components/console/HandoverDialog");
    const { rerender } = render(<HandoverDialog mode="pickup" trackingNumber={A} trackingCode="TNT-2" relayPointId="rp" onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByText("track.on_map").closest("a")!.getAttribute("href")).toContain("TNT-2");
    rerender(<HandoverDialog mode="pickup" trackingNumber={A} relayPointId="rp" onClose={() => {}} onDone={() => {}} />);
    expect(screen.queryByText("track.on_map")).toBeNull();
  });
});

describe("ExpectedParcels : état du contact du destinataire", () => {
  const item = (n: string, contact: "ACCOUNT" | "CONTACT" | "NONE" | null, mode: string | null = null) => ({ deliveryNeedId: n, title: `Colis ${n}`, recipientMode: mode, recipientContact: contact });

  it("compte, contact renseigné et personne à prévenir sont affichés ; aucun contact n'est montré", () => {
    render(<ExpectedParcels items={[item("1", "ACCOUNT", "ACCOUNT"), item("2", "CONTACT", "EXTERNAL"), item("3", "NONE", "NO_CONTACT")]} />);
    expect(screen.getAllByTestId("recipient-contact").map((e) => e.getAttribute("data-contact"))).toEqual(["ACCOUNT", "CONTACT", "NONE"]);
    expect(screen.getByText("manager.expected.contact_none")).toBeTruthy();
    expect(screen.getByText("manager.expected.contact_none_text")).toBeTruthy();
  });

  it("état inconnu ou absent : rien n'est affiché ni deviné ; liste vide : état vide existant", () => {
    render(<ExpectedParcels items={[item("1", null)]} />);
    expect(screen.queryByTestId("recipient-contact")).toBeNull();
    cleanup();
    render(<ExpectedParcels items={[]} />);
    expect(screen.getByText("manager.expected.empty.title")).toBeTruthy();
  });
});
