import { describe, expect, it } from "vitest";
import { collectImageRefs, contentSchema, withDefaults } from "@/lib/cms/fields";
import { pageDefinitions } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";

describe("content model", () => {
  it("every page's default content is valid", () => {
    for (const def of pageDefinitions) {
      const r = contentSchema(def.fields, sanitizeRichText).safeParse(def.defaults);
      expect(r.success, def.key).toBe(true);
    }
  });
  it("new fields fall back to defaults; unknown stored fields are dropped", () => {
    const merged = withDefaults({ a: "x", g: { b: "y", list: ["1"] } }, { a: "stored", extra: 1, g: { list: ["2", "3"] } });
    expect(merged).toEqual({ a: "stored", g: { b: "y", list: ["2", "3"] } });
  });
  it("rejects invalid values", () => {
    const def = pageDefinitions.find((d) => d.key === "asetukset")!;
    const bad = structuredClone(def.defaults) as { social: { instagram: string }; company: { privacyEmail: string } };
    bad.social.instagram = "http://insecure.example";
    expect(contentSchema(def.fields, sanitizeRichText).safeParse(bad).success).toBe(false);
    bad.social.instagram = "";
    bad.company.privacyEmail = "ei-sahkoposti";
    expect(contentSchema(def.fields, sanitizeRichText).safeParse(bad).success).toBe(false);
    const home = pageDefinitions.find((d) => d.key === "etusivu")!;
    const h = structuredClone(home.defaults) as { hero: { title: string; image: string } };
    h.hero.title = "rivi\nvaihto";
    expect(contentSchema(home.fields, sanitizeRichText).safeParse(h).success).toBe(false);
    h.hero.title = "ok";
    h.hero.image = "media:../../x";
    expect(contentSchema(home.fields, sanitizeRichText).safeParse(h).success).toBe(false);
  });
  it("finds image references anywhere in content", () => {
    const refs = collectImageRefs({ a: "builtin:hero", b: [{ c: "media:00000000-0000-4000-8000-000000000001" }], d: "teksti" });
    expect([...refs].sort()).toEqual(["builtin:hero", "media:00000000-0000-4000-8000-000000000001"]);
  });
});

describe("gallery field", () => {
  const def = pageDefinitions.find((d) => d.key === "liike-ja-hyvinvointi")!;
  const schema = contentSchema(def.fields, sanitizeRichText);
  const withGallery = (images: unknown) => ({ ...structuredClone(def.defaults), gallery: { heading: "Kuvia", images } });

  it("accepts images with optional captions", () => {
    const r = schema.safeParse(withGallery([
      { image: "media:00000000-0000-4000-8000-000000000001", caption: "Pienryhmä" },
      { image: "builtin:hero", caption: "" },
    ]));
    expect(r.success).toBe(true);
  });
  it("rejects invalid image references, multi-line captions and too many images", () => {
    expect(schema.safeParse(withGallery([{ image: "https://evil.example/x.jpg", caption: "" }])).success).toBe(false);
    expect(schema.safeParse(withGallery([{ image: "builtin:hero", caption: "rivi\nvaihto" }])).success).toBe(false);
    expect(schema.safeParse(withGallery(Array.from({ length: 25 }, () => ({ image: "builtin:hero", caption: "" })))).success).toBe(false);
  });
  it("every editable page has an (empty) gallery by default except contact and settings", () => {
    const withGalleries = pageDefinitions.filter((d) => "gallery" in d.fields).map((d) => d.key);
    expect(withGalleries).toEqual(["etusivu", "ura-ja-osaaminen", "opetus-ja-koulutus", "fysioterapia-ja-toimintakyky", "liike-ja-hyvinvointi", "uradynamo"]);
  });
});
