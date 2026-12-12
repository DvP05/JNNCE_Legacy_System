import { ImageResponse } from "next/og";
import { ApiError } from "@/lib/api";
import { CARD_TAGLINE, classLine, juniorsLine, outcomeLine } from "@/lib/card";
import { getCardForImage } from "@/lib/session";

export const revalidate = 3600;
export const alt = "JNNCE Legacy card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Legacy Ledger, light theme (values mirror lib/tokens.ts). next/og's built-in font is used.
const PAPER = "#f8efe6";
const INK = "#1e1a17";
const MUTED = "#6a5f56";
const PATH = "#e4572e";
const RULE = "#e2d3c3";

const CACHE = { "Cache-Control": "public, max-age=3600" };

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let card;
  try {
    card = await getCardForImage(slug);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      return new Response("Card not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    throw e;
  }
  const juniors = juniorsLine(card);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: PAPER,
          color: INK,
          padding: 72,
          border: `2px solid ${RULE}`,
        }}
      >
        <div style={{ display: "flex", fontSize: 26, letterSpacing: 2, color: MUTED, textTransform: "uppercase" }}>
          JNNCE Legacy
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 88, fontWeight: 700, lineHeight: 1, letterSpacing: -2 }}>
            {card.display_name}
          </div>
          <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 20 }}>{classLine(card)}</div>
          <div style={{ display: "flex", width: 120, height: 6, background: PATH, margin: "40px 0" }} />
          <div style={{ display: "flex", fontSize: 48, fontWeight: 500, lineHeight: 1.15 }}>{outcomeLine(card)}</div>
          {juniors && <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 16 }}>{juniors}</div>}
        </div>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 500 }}>{CARD_TAGLINE}</div>
      </div>
    ),
    { ...size, headers: CACHE },
  );
}
