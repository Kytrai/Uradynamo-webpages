import { describe, expect, it } from "vitest";
import { canCancel } from "@/lib/booking/cancellation";

const now = new Date("2026-11-02T08:00:00Z");
const future = new Date("2026-11-03T08:00:00Z");
const past = new Date("2026-11-01T08:00:00Z");

describe("canCancel", () => {
  it("allows cancelling future active bookings", () => {
    expect(canCancel({ status: "confirmed", startsAt: future }, now)).toEqual({ ok: true });
    expect(canCancel({ status: "pending", startsAt: future }, now)).toEqual({ ok: true });
  });
  it("refuses cancelled, failed and past bookings", () => {
    expect(canCancel({ status: "cancelled", startsAt: future }, now)).toEqual({ ok: false, reason: "already_cancelled" });
    expect(canCancel({ status: "failed", startsAt: future }, now)).toEqual({ ok: false, reason: "not_active" });
    expect(canCancel({ status: "confirmed", startsAt: past }, now)).toEqual({ ok: false, reason: "in_past" });
    expect(canCancel({ status: "confirmed", startsAt: now }, now)).toEqual({ ok: false, reason: "in_past" });
  });
});
