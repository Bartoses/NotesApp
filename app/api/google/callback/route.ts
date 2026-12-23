import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appOrigin, checkState, connect } from "@/lib/server-google";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const nonce = jar.get("sb_google")?.value ?? "";
  jar.delete({ name: "sb_google", path: "/api/google" });
  const back = (result: string) => NextResponse.redirect(`${appOrigin(req)}/?google=${result}`);
  if (!checkState(q.get("state") ?? "", nonce)) return back("expired");
  const code = q.get("code");
  if (!code) return back("cancelled");
  try {
    const { missing } = await connect(req, code);
    return back(missing ? "partial" : "connected");
  } catch (e) {
    console.error("google connect failed", e);
    return back("failed");
  }
}
