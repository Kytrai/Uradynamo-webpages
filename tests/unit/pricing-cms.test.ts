import { describe, expect, it } from "vitest";
import { priceGroups, pricing } from "@/content/pricing";
import { serviceAreas } from "@/content/services";
import { contentSchema } from "@/lib/cms/fields";
import { getPageDefinition } from "@/lib/cms/pages";
import { pricingDefaults, pricingForArea, toPricingData, type PricingContent } from "@/lib/cms/pricing";
import { sanitizeRichText } from "@/lib/cms/sanitize";

const def = getPageDefinition("hinnasto")!;
const schema = contentSchema(def.fields, sanitizeRichText);
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const fresh = () => structuredClone(pricingDefaults) as Mutable<PricingContent>;
const withoutId = <T extends { id: string }>(g: T) => Object.fromEntries(Object.entries(g).filter(([k]) => k !== "id"));

describe("Hinnasto as an admin page", () => {
  it("is an editable content page for /hinnasto with valid defaults", () => {
    expect(def).toMatchObject({ key: "hinnasto", path: "/hinnasto", group: "content" });
    expect(schema.safeParse(def.defaults).success).toBe(true);
  });

  it("renders the defaults exactly like the previous hard-coded price list", () => {
    const data = toPricingData(fresh());
    expect(data.title).toBe(pricing.title);
    expect(data.lead).toBe(pricing.lead);
    expect(data.overview).toEqual([...pricing.overview]);
    expect(data.disclaimer).toBe(pricing.disclaimer);
    expect(data.groups.map(withoutId)).toEqual(
      priceGroups.map((g) => {
        const out: Record<string, unknown> = withoutId(g);
        for (const k of ["subtitle", "intro", "details", "listGroups", "columns", "rows", "notes", "status", "cta"]) {
          if (out[k] === undefined) out[k] = undefined;
        }
        return out;
      }),
    );
    expect(data.intro).toEqual({ ...pricing.intro, columns: [...pricing.intro.columns], rows: [...pricing.intro.rows] });
    expect(data.booking).toEqual({
      title: pricing.booking.title,
      subtitle: pricing.booking.subtitle,
      paragraphs: [...pricing.booking.paragraphs],
      bookingLabel: pricing.booking.bookingCta.label,
      contactLabel: pricing.booking.contactCta.label,
    });
  });

  it("shows the same groups on each service area page as before", () => {
    const data = toPricingData(fresh());
    for (const area of serviceAreas) {
      expect(pricingForArea(data, area.slug).map((g) => g.title), area.slug).toEqual(
        priceGroups.filter((g) => g.areas.includes(area.slug)).map((g) => g.title),
      );
    }
  });

  it("follows edits: order, removed rows, new rows and hidden parts", () => {
    const c = fresh();
    c.groups.reverse();
    c.groups[0].rows = [{ label: "Uusi palvelu 30 min", price: "40 €" }, { label: "", price: "" }];
    c.groups[0].statusLabel = "";
    c.groups[0].ctaLabel = "";
    c.groups.push({ ...c.groups[1], title: c.groups[1].title });
    c.disclaimer = "";
    c.intro.ctaLabel = "";
    expect(schema.safeParse(c).success).toBe(true);
    const data = toPricingData(c);
    expect(data.groups[0].title).toBe(priceGroups.at(-1)!.title);
    expect(data.groups[0].rows).toEqual([{ label: "Uusi palvelu 30 min", price: "40 €" }]);
    expect(data.groups[0].status).toBeUndefined();
    expect(data.groups[0].cta).toBeUndefined();
    expect(data.disclaimer).toBe("");
    expect(data.intro.cta).toBeNull();
    const ids = data.groups.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("accepts site paths and https links only", () => {
    const c = fresh();
    for (const ok of ["/yhteystiedot", "/ajanvaraus?palvelu=fysioterapia", "https://example.com/x", ""]) {
      c.groups[0].ctaHref = ok;
      expect(schema.safeParse(c).success, ok).toBe(true);
    }
    for (const bad of ["javascript:alert(1)", "//evil.example", "http://insecure.example", "yhteystiedot", "/a b"]) {
      c.groups[0].ctaHref = bad;
      expect(schema.safeParse(c).success, bad).toBe(false);
    }
  });
});
