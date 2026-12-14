import { describe, expect, it } from "vitest";
import { adminBackTarget } from "@/components/admin/nav";

describe("adminBackTarget", () => {
  it("has no back link on the admin home and login", () => {
    expect(adminBackTarget("/admin")).toBeNull();
    expect(adminBackTarget("/admin/login")).toBeNull();
  });
  it("returns to the admin home from top-level sections and editors", () => {
    for (const path of [
      "/admin/kuvat",
      "/admin/videot",
      "/admin/palvelut",
      "/admin/varaukset",
      "/admin/kalenteri",
      "/admin/aukioloajat",
      "/admin/poikkeuspaivat",
      "/admin/juhlapyhat",
      "/admin/ajanvarausasetukset",
      "/admin/tapaamistavat",
      "/admin/tili",
      "/admin/sisalto/etusivu",
      "/admin/sisalto/ura-ja-osaaminen",
      "/admin/sisalto/asetukset",
    ]) {
      expect(adminBackTarget(path)).toEqual({ href: "/admin", label: "Takaisin ylläpitoon" });
    }
  });
  it("returns nested booking views to the bookings page", () => {
    expect(adminBackTarget("/admin/varaukset/abc-123")).toEqual({ href: "/admin/varaukset", label: "Takaisin varauksiin" });
  });
  it("ignores non-admin paths", () => {
    expect(adminBackTarget("/")).toBeNull();
  });
});
