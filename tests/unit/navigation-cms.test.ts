import { describe, expect, it } from "vitest";
import { legalNav, mainNav, serviceNav } from "@/content/site";
import { contentSchema, withDefaults } from "@/lib/cms/fields";
import { navigationDefaults, siteNavigation } from "@/lib/cms/navigation";
import { getPageDefinition, type SettingsContent } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";

const settings = (stored: unknown) => {
  const def = getPageDefinition("asetukset")!;
  const r = contentSchema(def.fields, sanitizeRichText).safeParse(withDefaults(def.defaults, stored));
  if (!r.success) throw r.error;
  return r.data as SettingsContent;
};

describe("menus and footer are editable under Asetukset", () => {
  it("settings published before the menu fields existed show the previous menus", () => {
    const old = structuredClone(getPageDefinition("asetukset")!.defaults) as Record<string, unknown>;
    delete old.navigation;
    const nav = siteNavigation(settings(old).navigation);
    expect(nav.serviceNav).toEqual(serviceNav);
    expect(nav.mainNav).toEqual(mainNav);
    expect(nav.headerNav.map((l) => l.href)).toEqual(["/uradynamo", "/hinnasto", "/yhteystiedot"]);
    expect(nav.labels).toEqual({
      services: "Palvelut",
      allServices: "Kaikki palvelut",
      book: "Varaa aika",
      footerServices: "Palvelut",
      footerSite: "UraDynamo",
      footerContact: "Yhteys",
      footerContactLink: "Ota yhteyttä",
    });
  });

  it("uses edited names, keeps the fixed link targets, and falls back for emptied names", () => {
    const nav = siteNavigation({
      ...navigationDefaults,
      hinnasto: "Hinnat",
      liikeJaHyvinvointi: "Liikunta",
      book: "  ",
      footerContact: "Ota yhteyttä",
    });
    expect(nav.mainNav.find((l) => l.href === "/hinnasto")!.label).toBe("Hinnat");
    expect(nav.serviceNav.at(-1)).toEqual({ href: "/liike-ja-hyvinvointi", label: "Liikunta" });
    expect(nav.labels.book).toBe("Varaa aika");
    expect(nav.labels.footerContact).toBe("Ota yhteyttä");
    expect(nav.mainNav.map((l) => l.href)).toEqual(mainNav.map((l) => l.href));
  });

  it("does not make link targets or legal links editable", () => {
    const fields = Object.keys(getPageDefinition("asetukset")!.fields.navigation as object);
    expect(JSON.stringify(getPageDefinition("asetukset")!.fields.navigation)).not.toMatch(/"href"|tietosuoja/i);
    expect(fields).toContain("type");
    expect(legalNav.map((l) => l.label)).toEqual(["Tietosuoja", "Ajanvarausehdot"]);
  });
});
