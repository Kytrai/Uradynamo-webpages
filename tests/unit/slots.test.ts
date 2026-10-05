import { describe, expect, it } from "vitest";
import { computeAvailability, type AvailabilityInput } from "@/lib/booking/slots";

const base: AvailabilityInput = {
  serviceId: "svc",
  durationMinutes: 60,
  // 2030-01-07 is a Monday.
  rules: [{ weekday: 1, startTime: "09:00", endTime: "12:00", serviceId: null }],
  exceptions: [],
  busy: [],
  fromDate: "2030-01-07",
  days: 7,
  earliest: { date: "2030-01-01", minutes: 0 },
  stepMinutes: 30,
};

describe("computeAvailability", () => {
  it("offers start times on the step grid that fit inside opening hours", () => {
    expect(computeAvailability(base)).toEqual([
      { date: "2030-01-07", slots: ["09:00", "09:30", "10:00", "10:30", "11:00"] },
    ]);
  });

  it("excludes times overlapping existing bookings", () => {
    const days = computeAvailability({
      ...base,
      busy: [{ date: "2030-01-07", startTime: "10:00", endTime: "11:00" }],
    });
    expect(days[0].slots).toEqual(["09:00", "11:00"]);
  });

  it("respects minimum notice on the first day", () => {
    const days = computeAvailability({ ...base, earliest: { date: "2030-01-07", minutes: 10 * 60 + 15 } });
    expect(days[0].slots).toEqual(["10:30", "11:00"]);
  });

  it("skips days fully blocked by an exception and partial blocks", () => {
    expect(computeAvailability({ ...base, exceptions: [{ date: "2030-01-07", startTime: null, endTime: null }] })).toEqual([]);
    const partial = computeAvailability({
      ...base,
      exceptions: [{ date: "2030-01-07", startTime: "09:00", endTime: "10:00" }],
    });
    expect(partial[0].slots).toEqual(["10:00", "10:30", "11:00"]);
  });

  it("applies service-specific rules only to that service", () => {
    const rules = [{ weekday: 2, startTime: "13:00", endTime: "14:00", serviceId: "other" }];
    expect(computeAvailability({ ...base, rules })).toEqual([]);
    expect(computeAvailability({ ...base, rules, serviceId: "other" })[0]).toEqual({
      date: "2030-01-08",
      slots: ["13:00"],
    });
  });

  it("returns nothing when the service is longer than the window", () => {
    expect(computeAvailability({ ...base, durationMinutes: 240 })).toEqual([]);
  });
});
