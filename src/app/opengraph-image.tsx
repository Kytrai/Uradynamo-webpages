import { ImageResponse } from "next/og";
import { MARK_CRESCENT, MARK_FIGURE, MARK_VIEWBOX } from "@/components/brand/BrandMark";
import { serviceAreas } from "@/content/services";
import { site } from "@/content/site";

export const alt = `${site.legalName} – ${site.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f5ede1",
          color: "#1e3928",
          padding: "72px 80px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, fontWeight: 600 }}>
          <svg viewBox={MARK_VIEWBOX} width="64" height="68">
            <path fill="#be8163" d={MARK_CRESCENT} />
            <path fill="#1e3928" stroke="#f5ede1" strokeWidth="14" d={MARK_FIGURE} />
          </svg>
          {site.name}
        </div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.04, letterSpacing: "-0.03em", maxWidth: 980 }}>
          {site.tagline}
        </div>
        <div style={{ display: "flex", gap: 28, fontSize: 26, color: "#8a5239" }}>
          {serviceAreas.map((a) => (
            <span key={a.slug}>{a.title}</span>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
