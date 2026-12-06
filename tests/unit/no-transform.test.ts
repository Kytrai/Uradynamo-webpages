import { describe, expect, it } from "vitest";
import { withNoTransform } from "@/lib/cloudflare/headers";

const run = (init: Record<string, string>) => {
  const h = new Headers(init);
  withNoTransform(h);
  return h.get("Cache-Control");
};

describe("HTML pages are not rewritten by Cloudflare (no injected analytics beacon)", () => {
  it("adds no-transform to HTML and keeps the existing cache directives", () => {
    expect(run({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate" }))
      .toBe("private, no-cache, no-store, max-age=0, must-revalidate, no-transform");
    expect(run({ "Content-Type": "text/html" })).toBe("no-transform");
  });
  it("does not add it twice", () => {
    expect(run({ "Content-Type": "text/html", "Cache-Control": "no-store, No-Transform" })).toBe("no-store, No-Transform");
  });
  it("leaves other content types alone", () => {
    expect(run({ "Content-Type": "application/json", "Cache-Control": "no-store" })).toBe("no-store");
    expect(run({ "Content-Type": "image/avif", "Cache-Control": "public, max-age=31536000, immutable" })).toBe("public, max-age=31536000, immutable");
    expect(run({})).toBeNull();
  });
});
