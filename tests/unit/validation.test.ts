import { describe, expect, it } from "vitest";
import { bookingSchema, contactSchema, idempotencyKeySchema, isLikelyBot } from "@/lib/validation";

describe("contactSchema", () => {
  it("accepts a valid message and normalises email", () => {
    const r = contactSchema.parse({ name: "Maija Meikäläinen", email: " Maija@Example.FI ", message: "Hei, haluaisin kysyä koulutuksesta." });
    expect(r.email).toBe("maija@example.fi");
    expect(r.phone).toBeUndefined();
  });

  it("rejects missing required fields with Finnish messages", () => {
    const r = contactSchema.safeParse({ name: "", email: "x", message: "" });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("Tarkista sähköpostiosoite");
  });

  it("rejects header injection in single-line fields", () => {
    expect(contactSchema.safeParse({ name: "A\r\nBcc: x@y.z", email: "a@b.fi", message: "Pitkä viesti tässä." }).success).toBe(false);
  });

  it("validates optional phone", () => {
    const base = { name: "Testi", email: "a@b.fi", message: "Pitkä viesti tässä." };
    expect(contactSchema.safeParse({ ...base, phone: "+358 40 123 4567" }).success).toBe(true);
    expect(contactSchema.safeParse({ ...base, phone: "soita" }).success).toBe(false);
  });
});

describe("bookingSchema", () => {
  const valid = { service: "uraohjaus", date: "2030-01-07", time: "09:00", name: "Testi Asiakas", email: "a@b.fi" };
  it("accepts a valid booking", () => expect(bookingSchema.safeParse(valid).success).toBe(true));
  it("rejects bad date/time/service", () => {
    expect(bookingSchema.safeParse({ ...valid, date: "2030-13-01" }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...valid, time: "25:00" }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...valid, service: "../etc" }).success).toBe(false);
  });
});

describe("isLikelyBot", () => {
  it("flags honeypot and too-fast submissions", () => {
    expect(isLikelyBot({ website: "http://spam" })).toBe(true);
    expect(isLikelyBot({ elapsedMs: 300 })).toBe(true);
    expect(isLikelyBot({ website: "", elapsedMs: 8000 })).toBe(false);
  });
});

describe("idempotencyKeySchema", () => {
  it("accepts UUIDs only", () => {
    expect(idempotencyKeySchema.safeParse("6f1c1f4e-2a2b-4c3d-8e9f-0a1b2c3d4e5f").success).toBe(true);
    expect(idempotencyKeySchema.safeParse("1").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("' or 1=1 --").success).toBe(false);
  });
});
