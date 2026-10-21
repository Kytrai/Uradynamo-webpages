import sanitizeHtml from "sanitize-html";

/**
 * Rich-text whitelist. Applied when content is saved AND again when it is
 * rendered (defence in depth). Everything else is removed: scripts, iframes,
 * styles, event handlers (on*), classes, and unsafe URL schemes.
 */
const options: sanitizeHtml.IOptions = {
  allowedTags: ["p", "h2", "h3", "strong", "em", "a", "ul", "ol", "li", "blockquote", "hr", "br"],
  allowedAttributes: { a: ["href", "target", "rel"] },
  allowedSchemes: ["https", "http", "mailto", "tel"],
  allowedSchemesAppliedToAttributes: ["href"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  // Map editor/pasted variants to the canonical tags.
  transformTags: {
    b: "strong",
    i: "em",
    h1: "h2",
    h4: "h3",
    h5: "h3",
    h6: "h3",
    a: (tagName, original) => {
      const href = (original.href ?? "").trim();
      const external = /^https?:\/\//i.test(href);
      const attribs: Record<string, string> = external ? { href, target: "_blank", rel: "noopener noreferrer" } : { href };
      return { tagName, attribs };
    },
  },
  exclusiveFilter: (frame) => frame.tag === "a" && !frame.attribs.href,
};

// Exact-input memoization retains the same whitelist on every distinct input.
// It stores only strings, not nodes or mutable content. Large inputs are never
// retained, and both entry count and total input/output size are bounded.
const sanitized = new Map<string, string>();
let cachedCharacters = 0;
export function sanitizeRichText(html: string): string {
  const input = html ?? "";
  const previous = sanitized.get(input);
  if (previous !== undefined) return previous;
  const clean = sanitizeHtml(input, options)
    .replace(/<p>\s*<\/p>/g, "")
    .trim();
  const size = input.length + clean.length;
  if (size <= 32_768) {
    while (sanitized.size >= 64 || cachedCharacters + size > 262_144) {
      const oldest = sanitized.keys().next().value!;
      cachedCharacters -= oldest.length + sanitized.get(oldest)!.length;
      sanitized.delete(oldest);
    }
    sanitized.set(input, clean);
    cachedCharacters += size;
  }
  return clean;
}
