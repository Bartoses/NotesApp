import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { day } from "@/lib/server-google";

export const maxDuration = 30;

/** What's already in the calendars on one day, however far ahead, so nothing is added twice. */
export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const [from, to] = [Number(q.get("from")), Number(q.get("to"))];
  if (!(from > 0 && to > from && to - from <= 2 * 86400000 && to < 4e12)) return NextResponse.json({ error: "Pick a day." }, { status: 400 });
  return NextResponse.json(await day(new Date(from), new Date(to)));
}
