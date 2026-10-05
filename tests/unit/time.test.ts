import { describe, expect, it } from "vitest";
import { formatDateFi, formatTimeFi, isValidDateString, isoWeekday, zonedParts, zonedToUtc } from "@/lib/booking/time";

describe("time helpers", () => {
  it("validates dates strictly", () => {
    expect(isValidDateString("2030-02-28")).toBe(true);
    expect(isValidDateString("2030-02-30")).toBe(false);
    expect(isValidDateString("30-02-2030")).toBe(false);
  });

  it("computes ISO weekdays", () => {
    expect(isoWeekday("2030-01-07")).toBe(1);
    expect(isoWeekday("2030-01-13")).toBe(7);
  });

  it("converts Helsinki wall-clock time to UTC across DST", () => {
    expect(zonedToUtc("2030-01-07", 9 * 60, "Europe/Helsinki").toISOString()).toBe("2030-01-07T07:00:00.000Z");
    expect(zonedToUtc("2030-07-01", 9 * 60, "Europe/Helsinki").toISOString()).toBe("2030-07-01T06:00:00.000Z");
  });

  it("reads wall-clock parts in a zone", () => {
    expect(zonedParts(new Date("2030-01-07T22:30:00Z"), "Europe/Helsinki")).toEqual({ date: "2030-01-08", minutes: 30 });
  });

  it("formats in Finnish", () => {
    expect(formatDateFi("2030-01-07")).toBe("maanantai 7.1.2030");
    expect(formatTimeFi("09:30")).toBe("9.30");
  });
});

describe("DST and day boundaries (Europe/Helsinki)", () => {
  const tz = "Europe/Helsinki";
  it("spring forward: 03:00–04:00 does not exist on 28 Mar 2027", () => {
    expect(zonedToUtc("2027-03-28", 2 * 60 + 30, tz).toISOString()).toBe("2027-03-28T00:30:00.000Z");
    expect(zonedToUtc("2027-03-28", 4 * 60, tz).toISOString()).toBe("2027-03-28T01:00:00.000Z");
  });
  it("fall back: 25 Oct 2026, 05:00 local is 03:00 UTC (EET)", () => {
    expect(zonedToUtc("2026-10-25", 5 * 60, tz).toISOString()).toBe("2026-10-25T03:00:00.000Z");
    expect(zonedToUtc("2026-10-25", 1 * 60, tz).toISOString()).toBe("2026-10-24T22:00:00.000Z");
  });
  it("Helsinki date changes before the UTC date", () => {
    expect(zonedParts(new Date("2026-12-31T22:30:00Z"), tz)).toEqual({ date: "2027-01-01", minutes: 30 });
    expect(zonedParts(new Date("2026-07-01T21:15:00Z"), tz)).toEqual({ date: "2026-07-02", minutes: 15 });
  });
});
