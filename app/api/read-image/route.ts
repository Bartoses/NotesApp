import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { NoteError } from "@/lib/server-ai";
import { checkKey, checkPasscode } from "@/lib/server-auth";
import { readImage } from "@/lib/server-image";

export const runtime = "nodejs";
export const maxDuration = 120;
const MAX = 4_000_000; // the host refuses larger requests anyway

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const denied = (await checkPasscode(req)) ?? checkKey();
  if (denied) return denied;
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return fail("That picture is too large.", 413);
  const jpeg = Buffer.from(await req.arrayBuffer());
  if (jpeg.length > MAX) return fail("That picture is too large.", 413);
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return fail("That isn't a picture SB can read.", 400);
  try {
    return NextResponse.json({ text: await readImage(jpeg) });
  } catch (err) {
    if (err instanceof NoteError) return fail(err.message, 422);
    if (err instanceof Anthropic.APIError) return fail("SB couldn't read that picture just now. Try again in a minute.", 502);
    throw err;
  }
}
