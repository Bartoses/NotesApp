import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { authUrl, googleConfigured, makeState } from "@/lib/server-google";

export async function POST(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  if (!googleConfigured) return NextResponse.json({ error: "Google sign-in isn't set up on the server yet." }, { status: 400 });
  const nonce = randomBytes(24).toString("hex");
  (await cookies()).set("sb_google", nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/google", maxAge: 600 });
  return NextResponse.json({ url: authUrl(req, makeState(nonce)) });
}
