import { NextResponse } from "next/server";
import { checkPasscode, MAX_GUESSES, wrongGuesses } from "@/lib/server-auth";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const guesses = await wrongGuesses();
  return NextResponse.json({ ok: true, ai: Boolean(process.env.ANTHROPIC_API_KEY), wrongGuesses: guesses, locked: guesses >= MAX_GUESSES });
}
