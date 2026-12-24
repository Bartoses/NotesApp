import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { chooseFolders, driveAccounts } from "@/lib/server-drive";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ accounts: await driveAccounts() });
}

/** Sets which folders SB may read. */
export async function PUT(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { email, folders } = (await req.json()) as { email: string; folders: { id: string; name: string }[] };
  if (!Array.isArray(folders) || folders.length > 30 || !folders.every((f) => /^[\w-]{1,200}$/.test(f?.id) && typeof f.name === "string")) {
    return NextResponse.json({ error: "Choose up to 30 folders." }, { status: 400 });
  }
  await chooseFolders(String(email), folders.map((f) => ({ id: f.id, name: f.name.slice(0, 200) })));
  return NextResponse.json({ ok: true });
}
