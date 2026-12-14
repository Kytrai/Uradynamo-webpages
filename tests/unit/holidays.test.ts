import { describe, expect, it } from "vitest";
import {
  annualRuleMatches, easterSunday, holidayOnDate, nextHolidayDate, resolveHolidayDate, type HolidayRow,
} from "@/lib/booking/holidays";
import { zonedParts } from "@/lib/booking/time";

const row = (value: Partial<HolidayRow> & Pick<HolidayRow, "id" | "name" | "rule">): HolidayRow => ({
  holiday_key: value.id, month: null, day: null, offset_days: null, date: null,
  recurring: 1, enabled: 1, builtin: 1, ...value,
});

/** Same rules the migration seeds, used here to test date calculation. */
const builtins: HolidayRow[] = [
  row({ id: "new-year", name: "Uudenvuodenpäivä", rule: "fixed", month: 1, day: 1 }),
  row({ id: "epiphany", name: "Loppiainen", rule: "fixed", month: 1, day: 6 }),
  row({ id: "good-friday", name: "Pitkäperjantai", rule: "easter", offset_days: -2 }),
  row({ id: "easter-sunday", name: "Pääsiäispäivä", rule: "easter", offset_days: 0 }),
  row({ id: "easter-monday", name: "2. pääsiäispäivä", rule: "easter", offset_days: 1 }),
  row({ id: "may-day", name: "Vappu", rule: "fixed", month: 5, day: 1 }),
  row({ id: "ascension", name: "Helatorstai", rule: "easter", offset_days: 39 }),
  row({ id: "midsummer-eve", name: "Juhannusaatto", rule: "midsummer-eve" }),
  row({ id: "midsummer-day", name: "Juhannuspäivä", rule: "midsummer-day" }),
  row({ id: "all-saints", name: "Pyhäinpäivä", rule: "all-saints" }),
  row({ id: "independence-day", name: "Itsenäisyyspäivä", rule: "fixed", month: 12, day: 6 }),
  row({ id: "christmas-eve", name: "Jouluaatto", rule: "fixed", month: 12, day: 24 }),
  row({ id: "christmas-day", name: "Joulupäivä", rule: "fixed", month: 12, day: 25 }),
  row({ id: "boxing-day", name: "Tapaninpäivä", rule: "fixed", month: 12, day: 26 }),
];
const byId = (id: string) => builtins.find(h => h.id === id)!;

describe("Finnish holiday rules", () => {
  it("resolves every default holiday to the correct date in 2026", () => {
    const expected: Record<string, string> = {
      "new-year": "2026-01-01",
      epiphany: "2026-01-06",
      "good-friday": "2026-04-03",
      "easter-sunday": "2026-04-05",
      "easter-monday": "2026-04-06",
      "may-day": "2026-05-01",
      ascension: "2026-05-14",
      "midsummer-eve": "2026-06-19",
      "midsummer-day": "2026-06-20",
      "all-saints": "2026-10-31",
      "independence-day": "2026-12-06",
      "christmas-eve": "2026-12-24",
      "christmas-day": "2026-12-25",
      "boxing-day": "2026-12-26",
    };
    for (const [id, date] of Object.entries(expected)) {
      expect(resolveHolidayDate(byId(id), 2026), id).toBe(date);
      expect(holidayOnDate(builtins, date)?.id, date).toBe(id);
    }
  });

  it("calculates Gregorian Easter and its offsets across many years", () => {
    const easterDates: [number, string][] = [
      [2024, "2024-03-31"], [2025, "2025-04-20"], [2026, "2026-04-05"], [2027, "2027-03-28"],
      [2028, "2028-04-16"], [2029, "2029-04-01"], [2030, "2030-04-21"], [2031, "2031-04-13"],
      [2032, "2032-03-28"], [2033, "2033-04-17"],
    ];
    for (const [year, date] of easterDates) expect(easterSunday(year), String(year)).toBe(date);
    expect(resolveHolidayDate(byId("good-friday"), 2027)).toBe("2027-03-26");
    expect(resolveHolidayDate(byId("easter-monday"), 2027)).toBe("2027-03-29");
    expect(resolveHolidayDate(byId("ascension"), 2027)).toBe("2027-05-06");
  });

  it("places Midsummer Eve on the Friday before Midsummer Day", () => {
    const midsummer: [number, string, string][] = [
      [2024, "2024-06-21", "2024-06-22"],
      [2025, "2025-06-20", "2025-06-21"],
      [2026, "2026-06-19", "2026-06-20"],
      [2027, "2027-06-25", "2027-06-26"],
      [2028, "2028-06-23", "2028-06-24"],
      [2029, "2029-06-22", "2029-06-23"],
      [2030, "2030-06-21", "2030-06-22"],
    ];
    for (const [year, eve, day] of midsummer) {
      expect(resolveHolidayDate(byId("midsummer-eve"), year), String(year)).toBe(eve);
      expect(resolveHolidayDate(byId("midsummer-day"), year), String(year)).toBe(day);
    }
  });

  it("places All Saints' Day on the Saturday between 31 Oct and 6 Nov", () => {
    expect(resolveHolidayDate(byId("all-saints"), 2024)).toBe("2024-11-02");
    expect(resolveHolidayDate(byId("all-saints"), 2025)).toBe("2025-11-01");
    expect(resolveHolidayDate(byId("all-saints"), 2026)).toBe("2026-10-31");
    expect(resolveHolidayDate(byId("all-saints"), 2027)).toBe("2027-11-06");
    expect(resolveHolidayDate(byId("all-saints"), 2028)).toBe("2028-11-04");
    expect(resolveHolidayDate(byId("all-saints"), 2029)).toBe("2029-11-03");
    expect(resolveHolidayDate(byId("all-saints"), 2030)).toBe("2030-11-02");
  });

  it("handles year boundaries and disabled or custom exclusions", () => {
    expect(holidayOnDate(builtins, "2026-12-31")).toBeNull();
    expect(holidayOnDate(builtins, "2027-01-01")?.id).toBe("new-year");
    expect(holidayOnDate([{ ...byId("new-year"), enabled: 0 }], "2027-01-01")).toBeNull();

    const oneOff = row({ id: "training", name: "Koulutus", rule: "custom", date: "2026-11-18", recurring: 0 });
    const annual = row({ id: "annual", name: "Vuosittainen", rule: "custom", month: 11, day: 18, recurring: 1 });
    expect(holidayOnDate([oneOff], "2026-11-18")?.id).toBe("training");
    expect(holidayOnDate([oneOff], "2027-11-18")).toBeNull();
    expect(holidayOnDate([annual], "2027-11-18")?.id).toBe("annual");
    expect(holidayOnDate([annual], "2026-11-18")?.id).toBe("annual");
  });

  it("reports the next occurrence for the admin list", () => {
    expect(nextHolidayDate(byId("christmas-eve"), "2026-10-06")).toBe("2026-12-24");
    expect(nextHolidayDate(byId("new-year"), "2026-12-31")).toBe("2027-01-01");
    expect(nextHolidayDate(byId("all-saints"), "2026-11-01")).toBe("2027-11-06");
    expect(nextHolidayDate(row({ id: "one", name: "Yksi", rule: "custom", date: "2026-11-18", recurring: 0 }), "2026-10-06"))
      .toBe("2026-11-18");
  });

  it("detects annual duplicates but not movable-date coincidences", () => {
    expect(annualRuleMatches(byId("christmas-eve"), 12, 24)).toBe(true);
    expect(annualRuleMatches(byId("christmas-eve"), 12, 25)).toBe(false);
    expect(annualRuleMatches(byId("easter-sunday"), 4, 5)).toBe(false);
  });

  it("uses the Europe/Helsinki calendar date at the UTC year boundary", () => {
    expect(zonedParts(new Date("2026-12-31T22:30:00Z"), "Europe/Helsinki").date).toBe("2027-01-01");
    expect(zonedParts(new Date("2026-12-24T22:30:00Z"), "Europe/Helsinki").date).toBe("2026-12-25");
    const helsinkiNewYear = zonedParts(new Date("2026-12-31T22:30:00Z"), "Europe/Helsinki").date;
    expect(holidayOnDate(builtins, helsinkiNewYear)?.id).toBe("new-year");
  });
});
