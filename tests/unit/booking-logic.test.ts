import { describe, expect, it } from "vitest";
import { bookingRequestHash, mapDatabaseError } from "@/lib/booking/booking-service";
import { retryDelayMinutes } from "@/lib/booking/outbox";
import { sniffImageType } from "@/lib/cms/media";

const base = { service: "uraohjaus", date: "2030-01-07", time: "09:00", name: "A B", email: "a@b.fi", phone: undefined, notes: undefined };

describe("booking logic", () => {
  it("request fingerprint is stable and detects changes", () => {
    expect(bookingRequestHash(base)).toBe(bookingRequestHash({ ...base, time: "09:00:00" }));
    expect(bookingRequestHash(base)).not.toBe(bookingRequestHash({ ...base, time: "09:30" }));
    expect(bookingRequestHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("maps database rejections to booking errors", () => {
    expect(mapDatabaseError({ code: "23P01" })).toMatchObject({ code: "slot_taken" });
    expect(mapDatabaseError({ code: "P0001", message: "slot_not_open" })).toMatchObject({ code: "slot_not_open" });
    expect(mapDatabaseError({ code: "P0001", message: "slot_taken" })).toMatchObject({ code: "slot_taken" });
    const other = { code: "08006" };
    expect(mapDatabaseError(other)).toBe(other);
  });
  it("retries email with growing delays", () => {
    expect([1, 2, 3, 4, 8, 20].map(retryDelayMinutes)).toEqual([1, 5, 15, 60, 1440, 1440]);
  });
  it("detects image types from bytes, not names", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns="))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("GIF89a"))).toBeNull();
  });
});
