import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import type { ProcessRequest } from "@/lib/schema";
import { NoteError, organize } from "@/lib/server-ai";
import { checkKey, checkPasscode } from "@/lib/server-auth";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const denied = (await checkPasscode(req)) ?? checkKey();
  if (denied) return denied;

  let body: ProcessRequest;
  try {
    body = (await req.json()) as ProcessRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!body.text?.trim()) return NextResponse.json({ error: "Empty note." }, { status: 400 });

  try {
    return NextResponse.json(await organize(body));
  } catch (err) {
    if (err instanceof NoteError) return NextResponse.json({ error: err.message }, { status: 422 });
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Rate limited by Anthropic. Try again shortly." }, { status: 429 });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "The Anthropic API key is invalid." }, { status: 500 });
    }
    if (err instanceof Anthropic.APIError) {
      const s = err.status;
      const thisNote = !!s && s >= 400 && s < 500 && s !== 408 && s !== 409; // trying the same note again won't help
      return NextResponse.json({ error: `AI error: ${err.message}` }, { status: thisNote ? 422 : 502 });
    }
    throw err;
  }
}
