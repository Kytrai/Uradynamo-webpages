import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentSchema } from "@/lib/cms/fields";
import { pageDefinitions } from "@/lib/cms/pages";
import { sanitizeRichText } from "@/lib/cms/sanitize";
import { collectVideoRefs, parseVideoLink, VIDEO_REF, videoEmbed } from "@/lib/cms/video-ref";
import { sniffVideo as sniffVideoType } from "@/lib/cloudflare/videos";

describe("video links", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL1", "youtube:dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "youtube:dQw4w9WgXcQ"],
    ["youtu.be/dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "youtube:dQw4w9WgXcQ"],
    ["https://vimeo.com/76979871", "vimeo:76979871"],
    ["https://vimeo.com/76979871/8272103f6e", "vimeo:76979871:8272103f6e"],
    ["https://player.vimeo.com/video/76979871?h=8272103f6e", "vimeo:76979871:8272103f6e"],
  ])("%s → %s", (input, ref) => {
    expect(parseVideoLink(input)).toBe(ref);
    expect(VIDEO_REF.test(ref)).toBe(true);
  });

  it.each([
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/channel/UC123",
    "https://vimeo.com/channels/staffpicks",
    "javascript:alert(1)",
    "",
    "ei linkki",
  ])("refuses %s", (input) => {
    expect(parseVideoLink(input)).toBeNull();
  });

  it("builds privacy-friendly players only for allowed providers", () => {
    expect(videoEmbed("youtube:dQw4w9WgXcQ")?.embedUrl).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    expect(videoEmbed("vimeo:76979871:8272103f6e")?.embedUrl).toBe("https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=8272103f6e");
    expect(videoEmbed("youtube:dQw4w9WgXcQ\"><script>")).toBeNull();
    expect(videoEmbed("https://evil.example/embed")).toBeNull();
    expect(videoEmbed("video:00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("collects video references from content", () => {
    const refs = collectVideoRefs({ a: [{ video: "youtube:dQw4w9WgXcQ" }, { video: "video:00000000-0000-4000-8000-000000000000" }], b: "media:x" });
    expect([...refs].sort()).toEqual(["video:00000000-0000-4000-8000-000000000000", "youtube:dQw4w9WgXcQ"]);
  });
});

describe("video file detection", () => {
  it("detects MP4, MOV and WebM from the bytes", () => {
    expect(sniffVideoType(readFileSync("tests/fixtures/esittely.mp4"))).toBe("video/mp4");
    expect(sniffVideoType(readFileSync("tests/fixtures/luento.webm"))).toBe("video/webm");
    const mov = Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from("ftypqt  ")]);
    expect(sniffVideoType(mov)).toBe("video/quicktime");
  });
  it("refuses other files, also renamed ones", () => {
    expect(sniffVideoType(Buffer.from("not a video at all, just text"))).toBeNull();
    expect(sniffVideoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull(); // JPEG
    const mkv = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("....matroska....")]);
    expect(sniffVideoType(mkv)).toBeNull();
  });
});

describe("videos in page content", () => {
  const def = pageDefinitions.find((d) => d.key === "opetus-ja-koulutus")!;
  const schema = contentSchema(def.fields, sanitizeRichText);
  const withVideos = (items: unknown[]) => ({ ...structuredClone(def.defaults), videos: { heading: "Videot", items } });

  it("accepts uploaded videos and YouTube/Vimeo links with a title", () => {
    const r = schema.safeParse(
      withVideos([
        { video: "video:00000000-0000-4000-8000-000000000000", title: "Esittely", poster: "" },
        { video: "youtube:dQw4w9WgXcQ", title: "Tervetuloa", poster: "builtin:hero" },
      ]),
    );
    expect(r.success).toBe(true);
  });
  it.each([
    [{ video: "https://evil.example/x", title: "x", poster: "" }],
    [{ video: "<iframe src=x>", title: "x", poster: "" }],
    [{ video: "youtube:dQw4w9WgXcQ", title: "", poster: "" }],
    [{ video: "youtube:dQw4w9WgXcQ", title: "rivi\nvaihto", poster: "" }],
    [{ video: "youtube:dQw4w9WgXcQ", title: "x", poster: "https://evil.example/x.jpg" }],
  ])("rejects %o", (item) => {
    expect(schema.safeParse(withVideos([item])).success).toBe(false);
  });
  it("limits the number of videos", () => {
    const many = Array.from({ length: 7 }, () => ({ video: "youtube:dQw4w9WgXcQ", title: "x", poster: "" }));
    expect(schema.safeParse(withVideos(many)).success).toBe(false);
  });
});
