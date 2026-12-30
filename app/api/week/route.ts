import { NextResponse } from "next/server";
import { checkKey, checkPasscode } from "@/lib/server-auth";
import { hasDatabase, hasSecret } from "@/lib/server-db";
import { CantPlan, planWeek } from "@/lib/server-week";

export const maxDuration = 300;

/** Suggests times for the coming week. The results arrive with the next sync. */
export async function POST(req: Request) {
  const denied = (await checkPasscode(req)) ?? checkKey();
  if (denied) return denied;
  if (!hasDatabase || !hasSecret) return NextResponse.json({ ran: false });
  const { tz, again, fix } = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ ran: await planWeek(String(tz), again === true ? "asked" : fix === true ? "fix" : "auto") });
  } catch (e) {
    if (e instanceof RangeError) return NextResponse.json({ error: "Unknown time zone." }, { status: 400 });
    if (e instanceof CantPlan) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error("my week failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "SB couldn't plan just now. Try again in a minute." }, { status: 502 });
  }
}
