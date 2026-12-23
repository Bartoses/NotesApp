import { ImageResponse } from "next/og";

// PNG app icons rendered on demand (192, 512, 180 for iPhone home screen).
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const size = [180, 192, 512].includes(Number(raw)) ? Number(raw) : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: size * 0.05, background: "#1f5b48" }}>
        <div style={{ width: size * 0.25, height: size * 0.43, background: "#fff", borderTopLeftRadius: size * 0.215, borderBottomLeftRadius: size * 0.215 }} />
        <div style={{ width: size * 0.25, height: size * 0.43, background: "#8cc4ac", borderTopRightRadius: size * 0.215, borderBottomRightRadius: size * 0.215 }} />
      </div>
    ),
    { width: size, height: size, headers: { "cache-control": "public, max-age=31536000, immutable" } },
  );
}
