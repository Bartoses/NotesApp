import { ImageResponse } from "next/og";

// PNG app icons rendered on demand (192, 512, 180 for iPhone home screen).
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const size = [180, 192, 512].includes(Number(raw)) ? Number(raw) : 192;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#4f46e5",
          color: "white",
          fontSize: size * 0.42,
          fontWeight: 800,
          fontFamily: "sans-serif",
          letterSpacing: -size * 0.01,
        }}
      >
        SB
      </div>
    ),
    { width: size, height: size, headers: { "cache-control": "public, max-age=31536000, immutable" } },
  );
}
