import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { feed } from "@/lib/server-google";

export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  // The device sends its own midnight, so "today" follows its time zone.
  const from = new Date(Number(new URL(req.url).searchParams.get("from")) || Date.now());
  return NextResponse.json(await feed(from));
}
