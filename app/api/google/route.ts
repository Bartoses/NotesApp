import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { disconnect, googleConfigured, listAccounts, redirectUri, setOpensMail } from "@/lib/server-google";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ configured: googleConfigured, redirectUri: redirectUri(req), accounts: await listAccounts() });
}

/** Whether Ask may open whole emails of an account. */
export async function PATCH(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { email, openMail } = (await req.json()) as { email: string; openMail: boolean };
  await setOpensMail(String(email), openMail === true);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { email } = (await req.json()) as { email: string };
  await disconnect(String(email));
  return NextResponse.json({ ok: true });
}
