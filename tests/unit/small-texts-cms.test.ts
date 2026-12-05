import { describe, expect, it } from "vitest";
import { contentSchema, withDefaults } from "@/lib/cms/fields";
import { getPageDefinition } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";

const parse = (key: string, stored: unknown) => {
  const def = getPageDefinition(key)!;
  const r = contentSchema(def.fields, sanitizeRichText).safeParse(withDefaults(def.defaults, stored));
  if (!r.success) throw r.error;
  return r.data as Record<string, unknown>;
};
const without = (key: string, ...fields: string[]) => {
  const c = structuredClone(getPageDefinition(key)!.defaults) as Record<string, unknown>;
  for (const f of fields) delete c[f];
  return c;
};

describe("small fixed texts are editable", () => {
  it("content published before the new fields existed shows the previous texts", () => {
    const home = parse("etusivu", without("etusivu", "areasEyebrow", "areasLink", "expertLink"));
    expect(home).toMatchObject({
      areasEyebrow: "Palvelut",
      areasLink: "Kaikki palvelut yhdellä silmäyksellä",
      expertLink: "Lue lisää UraDynamosta",
    });
    const services = parse("palvelut", without("palvelut", "helpBox", "servicePages"));
    expect(services).toMatchObject({
      helpBox: { text: "Etkö ole varma, mistä aloittaa?", bookingLabel: "Varaa tutustumiskeskustelu", contactLabel: "Ota yhteyttä" },
      servicePages: { bookLabel: "Varaa aika", othersHeading: "Muut palvelut" },
    });
    const pricing = parse("hinnasto", without("hinnasto", "serviceSection"));
    expect(pricing.serviceSection).toEqual({ eyebrow: "Hinnasto", heading: "Hinnat", link: "Koko hinnasto" });
  });

  it("an edited text is kept", () => {
    const home = parse("etusivu", { ...without("etusivu"), areasLink: "Katso kaikki palvelut", expertLink: "" });
    expect(home).toMatchObject({ areasLink: "Katso kaikki palvelut", expertLink: "" });
  });
});
