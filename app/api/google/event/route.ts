import { NextResponse } from "next/server";
import { z } from "zod";
import { checkPasscode } from "@/lib/server-auth";
import { addEvent, removeEvent } from "@/lib/server-google";

export const maxDuration = 30;

const Which = z.object({ account: z.string().min(3).max(200), key: z.string().min(8).max(100) });
const New = Which.extend({
  title: z.string().trim().min(1).max(300),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  minutes: z.number().int().min(5).max(1440),
  location: z.string().max(500),
  details: z.string().max(5000),
  timezone: z.string().max(60),
});

async function run(req: Request, work: (body: unknown) => Promise<void> | null) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const job = work(await req.json().catch(() => null));
  if (!job) return NextResponse.json({ error: "Something in the event isn't right. Check the date and time." }, { status: 400 });
  try {
    await job;
    return NextResponse.json({ ok: true });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return NextResponse.json({ error: m === "RECONNECT" ? "Google signed SB out. Connect it again in Settings." : m || "Google didn't answer." }, { status: 502 });
  }
}

/** Adds one event the user just approved. Only ever called by a tap: the AI has no way to reach this. */
export const POST = (req: Request) =>
  run(req, (b) => {
    const e = New.safeParse(b);
    return e.success ? addEvent(e.data) : null;
  });
/** Takes back an event SB added. It can't touch any other. */
export const DELETE = (req: Request) =>
  run(req, (b) => {
    const e = Which.safeParse(b);
    return e.success ? removeEvent(e.data.account, e.data.key) : null;
  });
