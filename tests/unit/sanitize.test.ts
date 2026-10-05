import { describe, expect, it } from "vitest";
import { sanitizeRichText } from "@/lib/cms/sanitize";

describe("sanitizeRichText", () => {
  it("keeps the editor's formatting", () => {
    const html = "<h2>Otsikko</h2><h3>Väli</h3><p><strong>B</strong> <em>K</em></p><ul><li>a</li></ul><ol><li>b</li></ol><blockquote><p>q</p></blockquote><hr>";
    expect(sanitizeRichText(html)).toBe("<h2>Otsikko</h2><h3>Väli</h3><p><strong>B</strong> <em>K</em></p><ul><li>a</li></ul><ol><li>b</li></ol><blockquote><p>q</p></blockquote><hr />");
  });
  it("removes scripts, frames, styles, event handlers and dangerous URLs", () => {
    const evil = `<script>alert(1)</script><iframe src="https://x"></iframe><style>*{}</style>
      <p style="color:red" onclick="x()" class="c">teksti</p><img src=x onerror=alert(1)>
      <a href="javascript:alert(1)">js</a><a href="data:text/html,x">data</a><a href="//evil.com">pr</a><svg onload=alert(1)></svg>`;
    const out = sanitizeRichText(evil);
    expect(out).not.toMatch(/script|iframe|style|onclick|onerror|onload|javascript:|data:|<img|<svg|evil\.com|class=/i);
    expect(out).toContain("<p>teksti</p>");
  });
  it("normalises links: external ones open safely in a new tab", () => {
    expect(sanitizeRichText('<a href="https://example.fi">x</a>')).toBe('<a href="https://example.fi" target="_blank" rel="noopener noreferrer">x</a>');
    expect(sanitizeRichText('<a href="/ajanvaraus" target="_top">x</a>')).toBe('<a href="/ajanvaraus">x</a>');
    expect(sanitizeRichText('<a href="mailto:a@b.fi">x</a>')).toBe('<a href="mailto:a@b.fi">x</a>');
  });
  it("maps other heading levels and drops empty paragraphs", () => {
    expect(sanitizeRichText("<h1>A</h1><h4>B</h4><p> </p><b>c</b><i>d</i>")).toBe("<h2>A</h2><h3>B</h3><strong>c</strong><em>d</em>");
  });
});
