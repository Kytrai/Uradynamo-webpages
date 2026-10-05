/**
 * Video references stored in page content (shared by the admin UI and server):
 *   video:<uuid>            uploaded to the site's own storage
 *   youtube:<11-char id>    YouTube (played from youtube-nocookie.com)
 *   vimeo:<id>[:<hash>]     Vimeo (hash = private/unlisted link)
 * Only these providers can be embedded, so content can never inject an
 * arbitrary iframe.
 */
export const VIDEO_REF =
  /^(video:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|youtube:[A-Za-z0-9_-]{11}|vimeo:\d{1,12}(:[0-9a-f]{6,20})?)$/;

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Turns a pasted YouTube or Vimeo link into a video reference, or null if the
 * link is not recognised.
 */
export function parseVideoLink(input: string): string | null {
  let url: URL;
  try {
    const raw = input.trim();
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") {
    return parts[0] && YT_ID.test(parts[0]) ? `youtube:${parts[0]}` : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = url.searchParams.get("v");
    if (parts[0] === "watch" && v && YT_ID.test(v)) return `youtube:${v}`;
    if (["embed", "shorts", "live", "v"].includes(parts[0] ?? "") && parts[1] && YT_ID.test(parts[1])) {
      return `youtube:${parts[1]}`;
    }
    return null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const rest = parts[0] === "video" ? parts.slice(1) : parts;
    const id = rest[0];
    if (!id || !/^\d{1,12}$/.test(id)) return null;
    const hash = (rest[1] && /^[0-9a-f]{6,20}$/.test(rest[1]) ? rest[1] : null) ?? url.searchParams.get("h");
    return hash && /^[0-9a-f]{6,20}$/.test(hash) ? `vimeo:${id}:${hash}` : `vimeo:${id}`;
  }
  return null;
}

export type VideoEmbed = {
  provider: "youtube" | "vimeo";
  providerName: string;
  /** Finnish inessive, e.g. "YouTubessa". */
  providerIn: string;
  embedUrl: string;
  watchUrl: string;
};

/** Privacy-friendly player URL for an embedded (YouTube/Vimeo) reference. */
export function videoEmbed(ref: string): VideoEmbed | null {
  if (!VIDEO_REF.test(ref)) return null;
  const [kind, id, hash] = ref.split(":");
  if (kind === "youtube") {
    return {
      provider: "youtube",
      providerName: "YouTube",
      providerIn: "YouTubessa",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
    };
  }
  if (kind === "vimeo") {
    const h = hash ? `&h=${hash}` : "";
    return {
      provider: "vimeo",
      providerName: "Vimeo",
      providerIn: "Vimeossa",
      embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1${h}`,
      watchUrl: `https://vimeo.com/${id}${hash ? `/${hash}` : ""}`,
    };
  }
  return null;
}

/** Every video reference in a content object. */
export function collectVideoRefs(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    if (VIDEO_REF.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    value.forEach((v) => collectVideoRefs(v, out));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectVideoRefs(v, out));
  }
  return out;
}
