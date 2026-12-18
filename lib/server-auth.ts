import { NextResponse } from "next/server";

// Single-user protection: every AI request must carry the app passcode.
// Set APP_PASSCODE in Vercel. Without it the AI routes refuse to run so a
// public URL can never spend your Anthropic credits.
export function checkPasscode(req: Request): NextResponse | null {
  const expected = process.env.APP_PASSCODE;
  if (!expected) {
    return NextResponse.json({ error: "APP_PASSCODE is not set on the server." }, { status: 500 });
  }
  const got = req.headers.get("x-sb-passcode") ?? "";
  if (got.length !== expected.length) {
    return NextResponse.json({ error: "Wrong passcode." }, { status: 401 });
  }
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return NextResponse.json({ error: "Wrong passcode." }, { status: 401 });
  return null;
}

export function checkKey(): NextResponse | null {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set on the server." }, { status: 500 });
  }
  return null;
}
