import { describe, expect, it } from "vitest";
import { closureState, daysUntil, formatDay, formatMoment, nextClosure, rangeProblem, sortClosures, todayIn } from "@/lib/closures";

const c = (id: string, startsOn: string, endsOn = startsOn) => ({ id, startsOn, endsOn });

describe("fermetures exceptionnelles", () => {
  it("le jour d'aujourd'hui se lit dans le fuseau du point", () => {
    const now = new Date("2026-12-31T23:30:00Z"); // minuit passé à Douala (UTC+1)
    expect(todayIn("Africa/Douala", now)).toBe("2027-01-01");
    expect(todayIn("America/Toronto", now)).toBe("2026-12-31");
    expect(todayIn("Fuseau/Inconnu", now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("jour en toutes lettres, dans la langue, sans décalage de fuseau", () => {
    expect(formatDay("2027-03-08", "fr")).toBe("lun. 8 mars 2027");
    expect(formatDay("2027-03-08", "en")).toContain("8 March 2027");
    expect(formatDay("pas-un-jour", "fr")).toBe("pas-un-jour");
  });

  it("instant lisible dans le fuseau du point, sans secondes", () => {
    const text = formatMoment("2027-01-01T07:00:00.000Z", "fr", "Africa/Douala");
    expect(text).toContain("1 janvier 2027");
    expect(text).toContain("08:00");
    expect(text).not.toContain("08:00:00");
  });

  it("état d'une fermeture : en cours, à venir, passée (bornes comprises)", () => {
    expect(closureState(c("a", "2027-03-08", "2027-03-10"), "2027-03-08")).toBe("ongoing");
    expect(closureState(c("a", "2027-03-08", "2027-03-10"), "2027-03-10")).toBe("ongoing");
    expect(closureState(c("a", "2027-03-08", "2027-03-10"), "2027-03-11")).toBe("past");
    expect(closureState(c("a", "2027-03-08"), "2027-03-07")).toBe("upcoming");
    expect(daysUntil("2027-03-08", "2027-03-05")).toBe(3);
    expect(daysUntil("2027-03-08", "2027-03-09")).toBe(0);
  });

  it("tri : en cours, puis à venir du plus proche au plus lointain, puis passées", () => {
    const list = [c("past", "2026-01-01"), c("far", "2027-06-01"), c("now", "2027-03-01", "2027-03-31"), c("near", "2027-04-01")];
    expect(sortClosures(list, "2027-03-15").map((x) => x.id)).toEqual(["now", "near", "far", "past"]);
    expect(nextClosure(list, "2027-03-15")?.id).toBe("now");
    expect(nextClosure([c("past", "2026-01-01")], "2027-03-15")).toBeNull();
    expect(nextClosure([], "2027-03-15")).toBeNull();
  });

  it("période invalide : incomplète, fin avant le début, plus d'un an", () => {
    expect(rangeProblem("", "2027-03-08")).toBe("incomplete");
    expect(rangeProblem("2027-03-08", "2027-03-05")).toBe("order");
    expect(rangeProblem("2027-03-08", "2027-03-08")).toBeNull();
    expect(rangeProblem("2027-01-01", "2027-12-31")).toBeNull();
    expect(rangeProblem("2027-01-01", "2028-01-02")).toBe("too_long");
  });
});
