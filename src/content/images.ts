/**
 * All photography used on the site, in one place.
 *
 * MVP: high-quality stock photos (Unsplash licence, free for commercial use)
 * act as temporary production images, plus the entrepreneur's own photos for
 * the expert sections. If an image cannot be loaded, a branded placeholder is
 * shown instead. To switch to the client's own photos:
 *   1. Put the files in /public/images/ (e.g. /public/images/hero.jpg).
 *   2. Change `src` below to the local path ("/images/hero.jpg"), and update
 *      `width`, `height` and `alt`.
 * Layouts crop images with object-fit, so any reasonably sized landscape or
 * portrait photo works. `position` sets the focal point (CSS object-position).
 */
export type SiteImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** CSS object-position, e.g. "50% 30%". Defaults to center. */
  position?: string;
};

const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=2400&q=80`;

export const images = {
  hero: {
    src: unsplash("photo-1571019613454-1cb2f99b2d8b"),
    alt: "Nainen harjoittelee kevyesti valoisassa tilassa",
    width: 2400,
    height: 1600,
    position: "50% 35%",
  },
  career: {
    src: unsplash("photo-1573497620053-ea5300f94f21"),
    alt: "Kaksi ihmistä keskustelee työhuoneessa",
    width: 2400,
    height: 1600,
  },
  teaching: {
    src: unsplash("photo-1524178232363-1fb2b075b655"),
    alt: "Opetustilanne luokkahuoneessa",
    width: 2400,
    height: 1600,
  },
  physio: {
    src: unsplash("photo-1576091160550-2173dba999ef"),
    alt: "Terveydenhuollon ammattilainen työssään",
    width: 2400,
    height: 1600,
  },
  movement: {
    src: unsplash("photo-1544367567-0f2fcb009e0b"),
    alt: "Nainen tekee liikeharjoitusta ulkona",
    width: 2400,
    height: 1600,
  },
  /**
   * The entrepreneur's own photos (from the brand material). Interim quality:
   * replace with professional portraits when available.
   */
  expert: {
    src: "/images/johanna-muotokuva.jpg",
    alt: "Johanna Ojala hymyilee kameralle",
    width: 690,
    height: 870,
    position: "50% 30%",
  },
  expertActive: {
    src: "/images/johanna-sali.jpg",
    alt: "Johanna Ojala kuntosalilla",
    width: 505,
    height: 760,
    position: "50% 20%",
  },
  conversation: {
    src: unsplash("photo-1600880292203-757bb62b4baf"),
    alt: "Keskustelu pöydän ääressä",
    width: 2400,
    height: 1600,
  },
  learning: {
    src: unsplash("photo-1522202176988-66273c2fd55f"),
    alt: "Opiskelijat työskentelevät yhdessä",
    width: 2400,
    height: 1600,
  },
  outdoors: {
    src: unsplash("photo-1476480862126-209bfaa8edc8"),
    alt: "Juoksija polulla luonnossa",
    width: 2400,
    height: 1600,
  },
  workspace: {
    src: unsplash("photo-1497366216548-37526070297c"),
    alt: "Valoisa moderni työtila",
    width: 2400,
    height: 1600,
  },
} satisfies Record<string, SiteImage>;
