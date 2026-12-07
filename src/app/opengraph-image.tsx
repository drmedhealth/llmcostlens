import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const alt = "LLMCostLens: live AI token usage and estimated spend, by company and model";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BARS = [38, 52, 44, 70, 58, 86, 74, 102, 90, 128, 112, 150, 138, 176, 160, 204, 188, 232];

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#0B0D10",
        color: "#E8EAED",
        padding: 72,
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, color: "#9AA1AB" }}
      >
        <div style={{ width: 22, height: 22, background: "#C6F432" }} />
        OPENROUTER TOKEN OBSERVATORY
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>
          LLM
          <span style={{ background: "#C6F432", color: "#0B0D10", padding: "0 12px" }}>Cost</span>
          Lens
        </div>
        <div style={{ fontSize: 36, color: "#9AA1AB", maxWidth: 900 }}>
          Live AI token usage and estimated spend, by company and model.
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 240 }}>
        {BARS.map((h, i) => (
          <div
            key={i}
            style={{
              width: 44,
              height: h,
              background: i % 3 === 0 ? "#38D6F5" : i % 3 === 1 ? "#C6F432" : "#FF8A3D",
            }}
          />
        ))}
      </div>
    </div>,
    size,
  );
}
