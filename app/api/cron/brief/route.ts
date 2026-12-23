import { NextResponse } from "next/server";
import { same } from "@/lib/server-db";
import { organizeInbox } from "@/lib/server-capture";
import { sendBriefs } from "@/lib/server-push";

export const maxDuration = 300;

/** Called hourly by Vercel, which sends CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  await organizeInbox().catch((e) => console.error("inbox", e)); // anything left over from an interrupted run
  return NextResponse.json({ sent: await sendBriefs() });
}
