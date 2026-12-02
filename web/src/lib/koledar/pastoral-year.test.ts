/** US-010: the pastoral year runs from 1 September to 31 August. */
import { describe, expect, it } from "vitest";
import { adventStart, inSeason, monthsOf, parseYear, pastoralYear } from "./pastoral-year";

describe("pastoralYear [unit]", () => {
  it("2026-12-02 → 2026-09-01 … 2027-08-31, 2026/27; 2027-09-01 → 2027/28", () => {
    expect(pastoralYear("2026-12-02")).toMatchObject({ from: "2026-09-01", to: "2027-08-31", label: "2026/27", key: "2026-27" });
    expect(pastoralYear("2027-09-01").label).toBe("2027/28");
    expect(pastoralYear("2027-08-31").label).toBe("2026/27");
    expect(pastoralYear("2099-12-31").label).toBe("2099/00");
  });

  it("?leto: a valid pair or nothing", () => {
    expect(parseYear("2025-26")?.label).toBe("2025/26");
    for (const bad of ["2025-27", "2025/26", "abc", "", null, undefined, "1800-01"]) expect(parseYear(bad)).toBeNull();
  });

  it("months September to August", () => {
    expect(monthsOf(pastoralYear("2026-12-02"))).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08"]);
  });

  it("Advent 2026: 29 November to 24 December; oratorij from 30 days before its first event", () => {
    expect(adventStart(2026)).toBe("2026-11-29");
    expect(adventStart(2027)).toBe("2027-11-28");
    expect(inSeason("advent", "2026-11-28")).toBe(false);
    expect(inSeason("advent", "2026-11-29")).toBe(true);
    expect(inSeason("advent", "2026-12-24")).toBe(true);
    expect(inSeason("advent", "2026-12-25")).toBe(false);
    expect(inSeason("oratorij", "2027-06-05", ["2027-07-05", "2027-07-10"])).toBe(true);
    expect(inSeason("oratorij", "2027-07-11", ["2027-07-05", "2027-07-10"])).toBe(false);
    expect(inSeason("oratorij", "2027-06-04", ["2027-07-05"])).toBe(false);
    expect(inSeason("oratorij", "2027-06-01", [])).toBe(false);
  });
});
