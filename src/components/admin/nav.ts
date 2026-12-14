import { pageDefinitions } from "@/lib/cms/pages";

export type AdminNavGroup = { title: string; links: { href: string; label: string }[] };

/**
 * Explicit back navigation for admin subpages (never browser-back only).
 * Top-level sections return to the admin home; nested views return to their
 * parent admin view. Pure function so it stays unit-testable.
 */
export function adminBackTarget(pathname: string): { href: string; label: string } | null {
  if (pathname === "/admin" || pathname === "/admin/login") return null;
  if (pathname.startsWith("/admin/varaukset/")) return { href: "/admin/varaukset", label: "Takaisin varauksiin" };
  if (pathname.startsWith("/admin/")) return { href: "/admin", label: "Takaisin ylläpitoon" };
  return null;
}

export const adminNav: AdminNavGroup[] = [
  { title: "", links: [{ href: "/admin", label: "Yleiskatsaus" }] },
  {
    title: "Sisältö",
    links: pageDefinitions.filter((d) => d.group === "content").map((d) => ({ href: `/admin/sisalto/${d.key}`, label: d.label })),
  },
  {
    title: "Media",
    links: [
      { href: "/admin/kuvat", label: "Kuvat" },
      { href: "/admin/videot", label: "Videot" },
    ],
  },
  {
    title: "Ajanvaraus",
    links: [
      { href: "/admin/kalenteri", label: "Kalenteri" },
      { href: "/admin/varaukset", label: "Varaukset" },
      { href: "/admin/yhteydenotot", label: "Yhteydenotot" },
      { href: "/admin/palvelut", label: "Palvelut" },
      { href: "/admin/aukioloajat", label: "Aukioloajat" },
      { href: "/admin/poikkeuspaivat", label: "Poikkeuspäivät" },
      { href: "/admin/juhlapyhat", label: "Juhlapyhät" },
    ],
  },
  {
    title: "Asetukset",
    links: [
      { href: "/admin/sisalto/asetukset", label: "Perustiedot, valikot ja some" },
      { href: "/admin/sisalto/sahkopostit", label: "Asiakkaan sähköpostit" },
      { href: "/admin/tapaamistavat", label: "Tapaamistavat" },
      { href: "/admin/ajanvarausasetukset", label: "Ajanvarauksen säännöt" },
    ],
  },
];
