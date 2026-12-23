import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { callSync, decrypt, encrypt, MIN_SYNC_PASSCODE, STORE } from "@/lib/server-sync";

export const runtime = "nodejs";
export const maxDuration = 60;

interface Change {
  key: string;
  base: number;
  deleted: boolean;
  json: string | null;
}
interface Row {
  key: string;
  seq: number;
  deleted: boolean;
  payload: string | null;
}

export async function POST(req: Request) {
  const denied = checkPasscode(req);
  if (denied) return denied;
  if ((process.env.APP_PASSCODE ?? "").length < MIN_SYNC_PASSCODE) {
    return NextResponse.json({ error: `Sync needs APP_PASSCODE to be at least ${MIN_SYNC_PASSCODE} characters.` }, { status: 400 });
  }
  try {
    const body = (await req.json()) as { store?: string; since?: number; changes?: Change[] };
    // The app moved to another database: this device must compare everything afresh.
    if (body.store !== STORE) return NextResponse.json({ store: STORE, moved: true });
    if (body.changes?.length) {
      const data = await callSync({
        p_changes: body.changes.map((c) => ({
          key: c.key,
          base: c.base,
          deleted: c.deleted,
          payload: c.deleted || c.json === null ? null : encrypt(c.json, c.key),
        })),
      });
      return NextResponse.json({ accepted: data.accepted });
    }
    const data = await callSync({ p_since: body.since ?? 0 });
    return NextResponse.json({
      rows: (data.rows as Row[]).map((r) => ({
        key: r.key,
        seq: r.seq,
        deleted: r.deleted,
        json: r.payload ? decrypt(r.payload, r.key) : null,
      })),
    });
  } catch (e) {
    console.error("sync failed", e);
    return NextResponse.json({ error: e instanceof Error && e.message ? e.message : "Sync failed." }, { status: 502 });
  }
}
