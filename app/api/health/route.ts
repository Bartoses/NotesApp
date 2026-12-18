import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";

export async function GET(req: Request) {
  const denied = checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ai: Boolean(process.env.ANTHROPIC_API_KEY) });
}
