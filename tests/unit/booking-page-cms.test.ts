import { describe, expect, it } from "vitest";
import { bookingTexts } from "@/content/booking";
import { bookingFlowTexts, bookingPageDefaults, type BookingPageContent } from "@/lib/cms/booking-page";
import { contentSchema } from "@/lib/cms/fields";
import { getPageDefinition } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const fresh = () => structuredClone(bookingPageDefaults) as Mutable<BookingPageContent>;

describe("Ajanvaraus as an admin page", () => {
  it("is an editable content page for /ajanvaraus with valid defaults", () => {
    const def = getPageDefinition("ajanvaraus")!;
    expect(def).toMatchObject({ key: "ajanvaraus", path: "/ajanvaraus", group: "content" });
    expect(contentSchema(def.fields, sanitizeRichText).safeParse(def.defaults).success).toBe(true);
  });

  it("defaults reproduce the previous hard-coded texts", () => {
    const d = bookingPageDefaults;
    expect(d.heading).toBe(bookingTexts.heading);
    expect(d.lead).toBe(bookingTexts.lead);
    expect(d.seo).toMatchObject({ title: bookingTexts.meta.title, description: bookingTexts.meta.description });
    expect(bookingFlowTexts(d)).toEqual({
      steps: bookingTexts.steps,
      organisationNote: bookingTexts.organisationNote,
      organisationLink: "Ota yhteyttä",
      unavailable: bookingTexts.unavailable,
      slotTaken: bookingTexts.slotTaken,
      slotNotOpen: bookingTexts.slotNotOpen,
      cancellation: bookingTexts.cancellation,
    });
  });

  it("uses edited texts, falls back for emptied required ones, keeps the cancellation rule in code", () => {
    const c = fresh();
    c.steps.date = "Päivämäärä";
    c.steps.time = "";
    c.messages.slotTaken = "";
    c.organisationNote = "";
    const t = bookingFlowTexts(c);
    expect(t.steps).toEqual(["Palvelu", "Päivämäärä", "Aika", "Tiedot", "Tarkistus"]);
    expect(t.slotTaken).toBe(bookingTexts.slotTaken);
    expect(t.organisationNote).toBe("");
    expect(t.cancellation).toBe(bookingTexts.cancellation);
    expect(Object.keys(getPageDefinition("ajanvaraus")!.fields)).not.toContain("cancellation");
  });
});
