/**
 * All photography used on the site, in one place.
 *
 * The entrepreneur's own photos fill the home hero, the physio and movement
 * services and the expert sections; the other slots still use stock photos
 * (Unsplash licence) as temporary images. If an image cannot be loaded, a
 * branded placeholder is shown instead.
 *
 * Own photos: put the original in assets/photos/, add it to
 * scripts/build-photos.mjs and run it. It writes responsive AVIF, WebP and
 * JPEG variants to public/images/<name>-<width>.<ext> without ever scaling a
 * photo up. Then add an entry below with `own(name, widths, …)`.
 *
 * Layouts crop images with object-fit: cover (never stretched). `position`
 * sets the focal point (CSS object-position) so faces stay in frame.
 */
export type SiteImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** CSS object-position, e.g. "50% 30%". Defaults to center. */
  position?: string;
  /**
   * Same-origin responsive variants: `${base}-${w}.{avif,webp,jpg}` for each
   * width (ascending; the last one is the original's width).
   */
  responsive?: { base: string; widths: number[] };
};

const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=2400&q=80`;

/** One of our own photos, with its responsive variants in /public/images. */
const own = (name: string, widths: number[], image: Omit<SiteImage, "src" | "width" | "responsive">): SiteImage => {
  const width = widths[widths.length - 1];
  return { ...image, src: `/images/${name}-${width}.jpg`, width, responsive: { base: `/images/${name}`, widths } };
};

export const images = {
  hero: own("studio-sivuvenytys", [640, 1068], {
    alt: "Johanna Ojala tekee sivuvenytystä joogamatolla UraDynamon studiolla",
    height: 738,
    position: "66% 45%",
  }),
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
  physio: own("studio-tasapaino", [640, 1068], {
    alt: "Johanna Ojala tekee tasapaino- ja keskivartaloharjoitusta konttausasennossa",
    height: 735,
    position: "58% 55%",
  }),
  movement: own("studio-venytys", [640, 1068], {
    alt: "Johanna Ojala venyttelee alaspäin katsovassa koirassa joogamatolla",
    height: 711,
    position: "60% 72%",
  }),
  /** The entrepreneur's own portraits. */
  expert: own("johanna-muotokuva", [640, 876], {
    alt: "Johanna Ojala hymyilee kameralle",
    height: 838,
    position: "55% 35%",
  }),
  expertActive: own("johanna-koysi", [640, 1068], {
    alt: "Johanna Ojala tarttuu kiipeilyköyteen UraDynamon studiolla",
    height: 1210,
    position: "40% 30%",
  }),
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
