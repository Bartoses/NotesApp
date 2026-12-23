import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { disconnect, googleConfigured, listAccounts, redirectUri } from "@/lib/server-google";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ configured: googleConfigured, redirectUri: redirectUri(req), accounts: await listAccounts() });
}

export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { email } = (await req.json()) as { email: string };
  await disconnect(String(email));
  return NextResponse.json({ ok: true });
}
