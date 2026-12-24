import { NextResponse } from "next/server";
import type { DriveDraft } from "@/lib/drive";
import { checkPasscode } from "@/lib/server-auth";
import { saveDraft } from "@/lib/server-drive";

export const maxDuration = 60;

/** Called only when the user taps Save on a document they were shown. */
export async function POST(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const d = (await req.json()) as DriveDraft;
  if (typeof d.title !== "string" || !d.title.trim() || typeof d.body !== "string" || !d.body.trim() || d.body.length > 500_000) {
    return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  }
  try {
    return NextResponse.json(await saveDraft(d));
  } catch (e) {
    const m = e instanceof Error ? e.message : "failed";
    return NextResponse.json({ error: m === "RECONNECT" ? "Google signed SB out. Connect it again in Settings." : m }, { status: 502 });
  }
}
