import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { listFolders } from "@/lib/server-drive";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  try {
    return NextResponse.json({ folders: await listFolders(q.get("email") ?? "", (q.get("name") ?? "").trim().slice(0, 100)) });
  } catch (e) {
    const m = e instanceof Error ? e.message : "failed";
    return NextResponse.json({ error: m === "RECONNECT" ? "Google signed SB out. Connect it again." : m }, { status: 502 });
  }
}
