import { describe, expect, it } from "vitest";
import { isOverdue, unretrievedRows } from "@/lib/unretrieved";
import type { RelayParcelEntry, RelayPointPricingPolicy } from "@/types/relayPoint";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const day = (n: number) => new Date(NOW - n * 86_400_000 - 3_600_000).toISOString();
const parcel = (id: string, status: RelayParcelEntry["status"], depositedAt?: string): RelayParcelEntry => ({ trackingNumber: id, relayPointId: "r", status, depositedAt, maskedRecipientName: "", maskedRecipientPhone: "" });
const policy = (gracePeriodDays: number) => ({ gracePeriodDays, currency: "XAF" }) as RelayPointPricingPolicy;

describe("colis non retirés", () => {
  it("ne garde que les colis encore au point, du plus ancien au plus récent", () => {
    const rows = unretrievedRows([parcel("a", "AT_HUB", day(1)), parcel("b", "PICKED_UP_FROM_HUB", day(9)), parcel("c", "AT_HUB", day(6))], policy(3), NOW);
    expect(rows.map((r) => r.parcel.trackingNumber)).toEqual(["c", "a"]);
  });

  it("compte les jours de dépassement par rapport aux jours gratuits du point", () => {
    const [r] = unretrievedRows([parcel("a", "AT_HUB", day(5))], policy(3), NOW);
    expect(r.days).toBe(5);
    expect(r.overdueDays).toBe(2);
    expect(isOverdue(r)).toBe(true);
    const [ok] = unretrievedRows([parcel("b", "AT_HUB", day(3))], policy(3), NOW);
    expect(ok.overdueDays).toBe(0);
    expect(isOverdue(ok)).toBe(false);
  });

  it("sans politique de frais, n'invente aucun délai", () => {
    const [r] = unretrievedRows([parcel("a", "AT_HUB", day(30))], null, NOW);
    expect(r.days).toBe(30);
    expect(r.overdueDays).toBeNull();
    expect(isOverdue(r)).toBe(false);
  });

  it("un colis sans date de dépôt compte 0 jour plutôt qu'une valeur fausse", () => {
    const [r] = unretrievedRows([parcel("a", "AT_HUB")], policy(2), NOW);
    expect(r.days).toBe(0);
  });
});
