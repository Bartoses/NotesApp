import { NextResponse } from "next/server";
import { same } from "@/lib/server-db";
import { sendBriefs } from "@/lib/server-push";

export const maxDuration = 60;

/** Called hourly by Vercel, which sends CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  return NextResponse.json({ sent: await sendBriefs() });
}
