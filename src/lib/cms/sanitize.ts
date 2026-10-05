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

export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html ?? "", options)
    .replace(/<p>\s*<\/p>/g, "")
    .trim();
}
