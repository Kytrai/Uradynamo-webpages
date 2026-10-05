import { sanitizeRichText } from "@/lib/cms/sanitize";

/**
 * Renders admin-edited rich text. Sanitised again at render time (it was
 * already sanitised on save) so only whitelisted tags and safe links remain.
 */
export function RichText({ html, className = "" }: { html: string; className?: string }) {
  const clean = sanitizeRichText(html);
  if (!clean) return null;
  return <div className={`rich-text ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />;
}
