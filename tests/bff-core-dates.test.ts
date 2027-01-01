import { describe, expect, it } from "vitest";
import { coreInstant, coreLocalDate, normalizeCoreDates } from "@/lib/bff/coreDates";
import { toSchedule } from "@/lib/bff/schedule";

// Formes observées sur le Core en ligne : une fermeture créée (`startsOn: [2027,3,8]`) et un instant en secondes.
describe("dates du Core", () => {
  it("une date seule en tableau devient AAAA-MM-JJ, sans jamais changer de jour", () => {
    expect(coreLocalDate([2027, 3, 8])).toBe("2027-03-08");
    expect(coreLocalDate([2027, 13, 8])).toBeNull();
    expect(coreLocalDate("2027-03-08")).toBeNull();
  });

  it("un instant : secondes avec décimales, millisecondes, tableau date-heure, texte", () => {
    expect(coreInstant(1798740653.737)).toBe("2026-12-31T18:10:53.737Z");
    expect(coreInstant(1798740653737)).toBe("2026-12-31T18:10:53.737Z");
    expect(coreInstant([2026, 12, 31, 12, 33, 3, 854213000])).toBe("2026-12-31T12:33:03.854Z");
    expect(coreInstant("1798740653.5")).toBe("2026-12-31T18:10:53.500Z");
    expect(coreInstant("2026-12-31T18:10:53Z")).toBe("2026-12-31T18:10:53Z");
    expect(coreInstant(null)).toBeUndefined();
    expect(coreInstant(12)).toBeUndefined();
  });

  it("convertit dans toute la réponse, selon le nom du champ seulement", () => {
    const body = normalizeCoreDates({
      id: "p1", capacity: 1798740653, handlingFee: 500, coordinates: [3, 11, 4],
      depositedAt: 1798740653.2, storageEndsAt: 1798740700,
      closures: [{ id: "c", startsOn: [2027, 3, 8], endsOn: [2027, 3, 9], label: "x" }],
      nextOpening: 1798740653, until: [2027, 1, 5, 10, 0, 0, 0],
      nested: { parcels: [{ pickedUpAt: 1798741000 }] },
    });
    expect(body.capacity).toBe(1798740653);
    expect(body.handlingFee).toBe(500);
    expect(body.coordinates).toEqual([3, 11, 4]);
    expect(body.depositedAt).toBe("2026-12-31T18:10:53.200Z");
    expect(body.storageEndsAt).toBe("2026-12-31T18:11:40.000Z");
    expect(body.closures[0]).toMatchObject({ startsOn: "2027-03-08", endsOn: "2027-03-09" });
    expect(body.nextOpening).toBe("2026-12-31T18:10:53.000Z");
    expect(body.until).toBe("2027-01-05T10:00:00.000Z");
    expect(body.nested.parcels[0].pickedUpAt).toBe("2026-12-31T18:16:40.000Z");
  });

  it("une réponse déjà en texte ISO reste intacte", () => {
    const body = normalizeCoreDates({ createdAt: "2026-12-31T10:00:00Z", startsOn: "2027-03-08" });
    expect(body).toEqual({ createdAt: "2026-12-31T10:00:00Z", startsOn: "2027-03-08" });
  });
});

describe("calendrier du point", () => {
  it("une fermeture exceptionnelle renvoyée par le Core apparaît dans la liste (elle était écartée)", () => {
    const raw = normalizeCoreDates({
      timezone: "Africa/Douala", hours: [{ dayOfWeek: 1, opensAt: "08:00", closesAt: "18:00" }],
      closures: [{ id: "d1266290", relayId: "r", startsOn: [2027, 3, 8], endsOn: [2027, 3, 8], label: "[TEST] Fermeture", reason: null }],
      openNow: false, nextOpening: 1798740653, closedBecause: "OUTSIDE_HOURS",
    });
    const schedule = toSchedule(raw);
    expect(schedule.closures).toEqual([{ id: "d1266290", startsOn: "2027-03-08", endsOn: "2027-03-08", label: "[TEST] Fermeture", reason: null }]);
    expect(schedule.nextOpening).toBe("2026-12-31T18:10:53.000Z");
  });

  it("même sans passer par la conversion centrale, l'heure de réouverture en secondes est lue", () => {
    expect(toSchedule({ timezone: "Africa/Douala", hours: [], closures: [], nextOpening: 1798740653 }).nextOpening).toBe("2026-12-31T18:10:53.000Z");
  });
});
