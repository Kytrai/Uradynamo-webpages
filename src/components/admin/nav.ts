import { pageDefinitions } from "@/lib/cms/pages";

export type AdminNavGroup = { title: string; links: { href: string; label: string }[] };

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
    ],
  },
  {
    title: "Asetukset",
    links: [
      { href: "/admin/sisalto/asetukset", label: "Perustiedot ja some" },
      { href: "/admin/ajanvarausasetukset", label: "Ajanvarauksen säännöt" },
    ],
  },
];
