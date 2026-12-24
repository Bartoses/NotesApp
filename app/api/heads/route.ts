import { NextResponse } from "next/server";
import { checkKey, checkPasscode } from "@/lib/server-auth";
import { hasDatabase, hasSecret } from "@/lib/server-db";
import { lookAhead } from "@/lib/server-heads";

export const maxDuration = 300;

/** Makes today's Heads up if there isn't one yet. The results arrive with the next sync. */
export async function POST(req: Request) {
  const denied = (await checkPasscode(req)) ?? checkKey();
  if (denied) return denied;
  if (!hasDatabase || !hasSecret) return NextResponse.json({ ran: false });
  const { tz, again } = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ ran: await lookAhead(String(tz), again === true) });
  } catch (e) {
    if (e instanceof RangeError) return NextResponse.json({ error: "Unknown time zone." }, { status: 400 });
    console.error("heads up failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "SB couldn't look ahead just now." }, { status: 502 });
  }
}
